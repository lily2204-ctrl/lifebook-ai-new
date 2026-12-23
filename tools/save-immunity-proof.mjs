#!/usr/bin/env node
// ── proof: save immunity — the image-save phase survives a blip ─────────────
// Owner order 2026-12-23, after book 7f46cbdb died with every gate passed:
// every Supabase write in the image-save phase (Storage upload, book-row
// update) gets 3 attempts with a growing wait. Momentary failure → the retry
// saves the book; persistent failure → the EXISTING loud stop, not a crash.
// Proved in BOTH directions, importing the module (savewrite.js) — a proof
// that re-types a rule proves a copy. server.js cannot be imported (it starts
// a listening server), so the wiring is proved on its source text.
//
// Run:  node tools/save-immunity-proof.mjs

import { withSaveRetry, SAVE_WRITE_ATTEMPTS, saveWriteWaitMs } from "../savewrite.js";
import fs from "fs";

let passed = 0, failed = 0;
const ok = (cond, label) => {
  if (cond) { passed++; console.log(`  ✅ ${label}`); }
  else      { failed++; console.log(`  ❌ ${label}`); }
};

// A write that fails `failTimes` times with the exact error that killed
// 7f46cbdb, then succeeds. Sleeps are captured, never actually waited.
function makeWrite(failTimes, value = "https://storage/book/cover.jpg") {
  const state = { calls: 0, waits: [], logs: [] };
  const fn = async () => {
    state.calls++;
    if (state.calls <= failTimes) throw new TypeError("fetch failed");
    return value;
  };
  const opts = {
    sleep: async (ms) => { state.waits.push(ms); },
    log: (msg) => { state.logs.push(msg); },
  };
  return { fn, opts, state };
}

console.log("━━━ כיוון רע #1: נפילה רגעית — הניסיון החוזר מציל ━━━");

// 1. One blip (the 7f46cbdb scenario): second attempt succeeds.
{
  const { fn, opts, state } = makeWrite(1);
  const out = await withSaveRetry("test cover db", fn, opts);
  ok(out === "https://storage/book/cover.jpg", "נפילה אחת — הכתיבה מצליחה בניסיון השני והערך עובר ללא נגיעה");
  ok(state.calls === 2, "בדיוק שני ניסיונות — לא יותר");
  ok(state.waits.length === 1 && state.waits[0] === 1000, "המתנה אחת של שנייה לפני הניסיון השני");
  ok(state.logs.length === 1 && state.logs[0].includes("fetch failed"), "הנפילה נרשמה ביומן עם הסיבה");
}

// 2. Two blips: third attempt succeeds, the waits GROW.
{
  const { fn, opts, state } = makeWrite(2);
  const out = await withSaveRetry("test page-0 storage", fn, opts);
  ok(out === "https://storage/book/cover.jpg", "שתי נפילות — הניסיון השלישי מציל");
  ok(state.calls === 3, "בדיוק שלושה ניסיונות");
  ok(state.waits.length === 2 && state.waits[0] === 1000 && state.waits[1] === 3000, "ההמתנה גדלה: 1 שנייה ואז 3 שניות");
}

console.log("\n━━━ כיוון רע #2: נפילה מתמשכת — עצירה רועשת כמו היום ━━━");

// 3. Persistent failure: throws the LAST real error after exactly 3 attempts.
{
  const { fn, opts, state } = makeWrite(99);
  let threw = null;
  try { await withSaveRetry("test cover db", fn, opts); }
  catch (e) { threw = e; }
  ok(threw instanceof TypeError && threw.message === "fetch failed", "אחרי שלושה כישלונות — השגיאה האמיתית נזרקת הלאה למסלול הרועש הקיים");
  ok(state.calls === 3, "בדיוק שלושה ניסיונות — אין ניסיון רביעי ואין לולאה");
  ok(state.waits.length === 2, "אין המתנה אחרי הניסיון האחרון — הכישלון יוצא מיד");
  ok(state.logs.length === 3 && state.logs[2].includes("giving up"), "הוויתור מוכרז ביומן לפני הזריקה");
}

// 4. The wrapper never invents a fallback or swallows the error silently.
{
  const { fn, opts } = makeWrite(99);
  const result = await withSaveRetry("x", fn, opts).then(() => "resolved", () => "rejected");
  ok(result === "rejected", "הבטחה שנכשלה נשארת כשלון — אין נתיב שקט חדש");
}

console.log("\n━━━ כיוון טוב: כתיבה בריאה עוברת ללא נגיעה ━━━");

// 5. Success on the first attempt: one call, zero waits, zero log lines.
{
  const { fn, opts, state } = makeWrite(0, { some: "value" });
  const out = await withSaveRetry("test healthy", fn, opts);
  ok(out && out.some === "value", "הערך המוחזר עובר כמות שהוא");
  ok(state.calls === 1, "קריאה אחת בלבד — אין ניסיונות מיותרים");
  ok(state.waits.length === 0 && state.logs.length === 0, "אפס המתנות ואפס שורות יומן — הנתיב הבריא לא שילם כלום");
}

// 6. The declared rule itself: 3 attempts, growing wait.
{
  ok(SAVE_WRITE_ATTEMPTS === 3, "חוק המודול: שלושה ניסיונות");
  ok(saveWriteWaitMs(1) === 1000 && saveWriteWaitMs(2) === 3000 && saveWriteWaitMs(2) > saveWriteWaitMs(1), "חוק המודול: ההמתנה גדלה (1s → 3s)");
}

console.log("\n━━━ החיווט: שתי פונקציות השמירה ב-server.js עטופות ━━━");

// server.js cannot be imported; the wiring is proved on the source text.
{
  const src = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
  ok(/import \{ withSaveRetry \} from "\.\/savewrite\.js"/.test(src), "server.js מייבא את הכלל מהמודול");

  const slice = (from, to) => {
    const a = src.indexOf(from), b = src.indexOf(to, a);
    return a >= 0 && b > a ? src.slice(a, b) : "";
  };
  const pageFn  = slice("async function savePageImage", "// Log effective style");
  const coverFn = slice("async function saveCoverImage", "// Run cover + pages 0 and 1");
  ok(pageFn.length > 0 && coverFn.length > 0, "שתי פונקציות השמירה נמצאו במקומן");

  for (const [name, body] of [["savePageImage", pageFn], ["saveCoverImage", coverFn]]) {
    ok(/withSaveRetry\([^)]*storage[`'"]/.test(body.replace(/\n/g, " ")) || body.includes("storage`"),
       `${name} — העלאת ה-Storage עטופה ב-withSaveRetry`);
    ok(body.includes("withSaveRetry") && /withSaveRetry\(`\$\{bookId\} [^`]*db`/.test(body),
       `${name} — עדכון שורת הספר עטוף ב-withSaveRetry`);
    const bare = [...body.matchAll(/await (uploadImageToStorage|updateBookField)\(/g)];
    ok(bare.length === 0, `${name} — אף fetch בשלב הזה לא נשאר בלי עטיפה (אפס קריאות חשופות)`);
  }

  // The fallback order survives: Storage failure still falls back to base64
  // (after retries), and the fallback itself goes to the DB through the wrapper.
  ok(pageFn.includes("Storage upload failed after retries, using base64") || pageFn.includes("Storage upload failed after retries"),
     "savePageImage — נפילת Storage מתמשכת עדיין נופלת ל-base64, אחרי הניסיונות");
  ok(coverFn.includes("Storage upload failed after retries, using base64"),
     "saveCoverImage — נפילת Storage מתמשכת עדיין נופלת ל-base64, אחרי הניסיונות");
}

console.log(`\n━━━ סיכום: ${passed} עברו, ${failed} נכשלו ━━━`);
process.exit(failed ? 1 : 0);
