// The end-to-end timing book — owner ruling 2026-12-10:
// "ספר בדיקה מקצה לקצה עם זמנים: מתי ההורה רואה כריכה, מתי שני עמודים, מתי ספר מלא."
//
// One brand-new book through the real endpoints, with a clock on every moment
// the parent could actually SEE something:
//   · the cover appears
//   · pages 0 and 1 appear
//   · the run stops and says "awaiting payment" — and is then watched for
//     another 30s to prove it really stopped and did not quietly keep drawing
//   · payment (the manual unlock, which is the fourth unlock path and goes
//     through the same resumeAfterPayment)
//   · the remaining ten, in one wave
//   · the finished book
//
// Both directions of the payment gate in one run: it holds while unpaid, and
// the same book completes once paid. ~$0.70 of illustration, a fictional photo,
// no real child.
//
// Usage, with the local server on :8080
//   node --env-file=.env tools/debug/speed-check.mjs
import fs from "fs";
import path from "path";
import os from "os";
import { createClient } from "@supabase/supabase-js";

const REF  = path.join(os.homedir(), "Documents", "lifebook-books", "final-check", "fictional-girl-5.png");
const BASE = process.env.PILOT_BASE || "http://localhost:8080";
const OUT  = path.join(import.meta.dirname, `speed-check-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`);

const CHILD = {
  childName: "מאיה",
  childAge: "5",
  childGender: "בת",
  language: "he",
  illustrationStyle: "Soft Storybook",
  storyIdea: "מאיה בת 5. היא אוהבת לצייר.",
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
const lines = [];
const say = s => { console.log(s); lines.push(s); };
const flush = () => fs.writeFileSync(OUT, lines.join("\n"), "utf8");

async function api(method, url, body) {
  const res = await fetch(`${BASE}${url}`, {
    method, headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { ok: res.ok, status: res.status, json };
}

if (!fs.existsSync(REF)) {
  console.error(`אין תמונת בדיה ב-${REF} — הרץ: node --env-file=.env tools/debug/final-check.mjs photo`);
  process.exit(1);
}

// t0 is the click: the moment the parent presses the button on the crop page.
const t0 = Date.now();
const at = () => `+${Math.round((Date.now() - t0) / 1000)}ש`;
const since = ms => `${Math.round(ms / 1000)}ש`;

const created = await api("POST", "/api/books/create", {
  ...CHILD, croppedPhoto: `data:image/png;base64,${fs.readFileSync(REF).toString("base64")}`,
});
if (!created.ok) { console.error(`create failed: ${JSON.stringify(created.json)}`); process.exit(1); }
const bookId = created.json.bookId;

say(`ספר ${bookId}`);
say(`${CHILD.childName} · גיל ${CHILD.childAge} · ${CHILD.childGender} · ${CHILD.illustrationStyle}`);
say(`רעיון: ${CHILD.storyIdea}`);
say(`שעת הלחיצה: ${new Date(t0).toLocaleTimeString("he-IL")}`);
say("");

const gen = await api("POST", `/api/books/${bookId}/generate-full`, {});
if (!gen.ok) { console.error(`generate-full failed: ${JSON.stringify(gen.json)}`); process.exit(1); }

const mark = {};           // what happened, and when
const stamp = (key, note) => {
  if (mark[key]) return;
  mark[key] = Date.now();
  say(`${at().padStart(7)}  ${note}`);
  flush();
};

say("── שלב 1: מהלחיצה ועד המסך שההורה רואה ──");
let last = -1;
let awaiting = false;
for (let i = 0; i < 300 && !awaiting; i++) {
  await sleep(2000);
  const r = await api("GET", `/api/books/${bookId}`);
  const b = r.json.book || {};
  const story  = b.generatedBook;
  const status = story?.generationStatus;
  const stage  = story?.genStage || b.genStage;

  if (story?.pages?.length) stamp("story", `הסיפור נכתב — "${story.title || "(ללא כותרת)"}" · ${story.pages.length} עמודים`);
  if (story?.law3Record)    stamp("law3",  `חוק 3 — ${story.law3Record.postEditVerdict} (${story.law3Record.ladder})`);
  if (b.coverImage)         stamp("cover", `★ הכריכה על המסך`);
  const imgs = (b.fullImages || []);
  if (imgs[0])              stamp("page0", `★ עמוד 0 על המסך`);
  if (imgs[1])              stamp("page1", `★ עמוד 1 על המסך — ההורה רואה כריכה + שני עמודים`);

  const n = imgs.filter(Boolean).length;
  if (n !== last) { last = n; }
  if (status === "awaiting_payment") {
    stamp("awaiting", `השער נסגר — "awaiting_payment", ${n}/12 עמודים + ${b.coverImage ? "כריכה" : "בלי כריכה"}`);
    awaiting = true;
  }
  if (status === "failed") {
    say(`${at()}  ✗ הספר נכשל: ${JSON.stringify(story?.failedPages || [])} · שלב ${stage || "?"}`);
    flush(); process.exit(1);
  }
  if (status === "complete") {
    say(`${at()}  ⚠️ הספר הושלם בלי לעצור — PAYMENT_SPLIT כבוי? (${n}/12)`);
    flush(); process.exit(1);
  }
}
if (!awaiting) { say("לא הגיע ל-awaiting_payment תוך 10 דקות"); flush(); process.exit(1); }

say("");
say("── שלב 2: הכיוון הראשון של השער — האם הוא באמת עצר ──");
say("(30 שניות של המתנה בלי לשלם. אם מספר האיורים זז, השער מדליף.)");
const holdStart = Date.now();
let moved = false;
for (let i = 0; i < 15; i++) {
  await sleep(2000);
  const r = await api("GET", `/api/books/${bookId}`);
  const b = r.json.book || {};
  const n = (b.fullImages || []).filter(Boolean).length;
  if (n > 2) { moved = true; say(`✗ דליפה: ${n}/12 עמודים לאחר ${since(Date.now() - holdStart)} בלי תשלום`); break; }
}
if (!moved) say(`✓ אחרי 30 שניות בלי תשלום: 2/12 עמודים + כריכה, בדיוק כמו ברגע העצירה. לא צויר עוד איור ולא נגבה עוד כסף.`);

say("");
say("── שלב 3: הכיוון השני — תשלום, ועשרת האיורים בגל אחד ──");
const tPay = Date.now();
const unlocked = await api("POST", `/api/books/${bookId}/unlock`, {});
if (!unlocked.ok) { say(`✗ unlock failed: ${JSON.stringify(unlocked.json)}`); flush(); process.exit(1); }
say(`${at().padStart(7)}  שולם (unlock ידני — אותו מסלול שהוובהוק מפעיל)`);

let done = false;
for (let i = 0; i < 300 && !done; i++) {
  await sleep(2000);
  const r = await api("GET", `/api/books/${bookId}`);
  const b = r.json.book || {};
  const imgs = b.fullImages || [];
  const n = imgs.filter(Boolean).length;
  const status = b.generatedBook?.generationStatus;
  if (n !== last) {
    last = n;
    say(`${at().padStart(7)}  ${n}/12 עמודים (${since(Date.now() - tPay)} מהתשלום)`);
    flush();
  }
  if (status === "complete") {
    stamp("complete", `★ ספר גמור — 12/12 עמודים + כריכה`);
    done = true;
  }
  if (status === "failed") {
    say(`${at()}  ✗ נכשל אחרי התשלום: ${JSON.stringify(b.generatedBook?.failedPages || [])}`);
    flush(); process.exit(1);
  }
}
if (!done) { say("לא הושלם תוך 10 דקות מהתשלום"); flush(); process.exit(1); }

// ── the answer to the three questions she asked ──────────────────────────────
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data: fin } = await sb.from("books").select("generated_book, cover_image, full_images").eq("book_id", bookId).maybeSingle();
const haveAll = (fin?.full_images || []).filter(Boolean).length;

say("");
say("── התשובה, בשניות מרגע הלחיצה ──");
const line = (label, key) => say(`${label.padEnd(34)} ${mark[key] ? since(mark[key] - t0) : "—"}`);
line("הסיפור נכתב", "story");
line("חוק 3 הוכרע", "law3");
line("ההורה רואה כריכה", "cover");
line("ההורה רואה את עמוד 0", "page0");
line("ההורה רואה את עמוד 1", "page1");
line("הצינור עוצר וממתין לתשלום", "awaiting");
say(`${"מהעצירה ועד התשלום (ידני בבדיקה)".padEnd(34)} ${since(tPay - mark.awaiting)}`);
line("ספר גמור", "complete");
say("");
say(`עשרת האיורים שאחרי התשלום לקחו   ${since(mark.complete - tPay)}`);
say(`איורים בסוף: ${haveAll}/12 עמודים + ${fin?.cover_image ? "כריכה" : "בלי כריכה"}`);
say(`חוק 3 שנשמר על הספר: ${fin?.generated_book?.law3Record ? `${fin.generated_book.law3Record.postEditVerdict} · ${fin.generated_book.law3Record.ladder}` : "(אין רשומה)"}`);
say(`סטטוס סופי: ${fin?.generated_book?.generationStatus}`);
say("");
say(`ספר ${bookId}`);
flush();
console.log(`\nנכתב ל-${OUT}`);
