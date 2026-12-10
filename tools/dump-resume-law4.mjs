// The resume branch of generate-full, measured in both directions.
//
// The defect, 2026-12-09: `law4` is assigned inside the STEP 2 block. On a
// re-run the story already exists, STEP 2 is skipped, and law4 stayed null —
// so `law4 ? castLookSentence(...) : ""` returned an empty string on every
// page and the secondary characters lost their fixed outfits. The mother of
// book 411e67a3 declares "a lavender cardigan, and soft gray trousers" and was
// drawn in a pink dress on page 9, trousers on the other eleven.
//
// It cost nothing to detect and would have cost nothing to prevent: the only
// visible symptom was a plainer book. That is exactly the class of bug that
// needs a test rather than a comment — the declaration already CLAIMED the
// resume path worked.
//
// This file does not import server.js (it boots a server and spends money). It
// reproduces the branch as data and checks the decision, then checks what
// castLookSentence actually produces on each side of it.
//
// Usage: node tools/dump-resume-law4.mjs
import { castLookSentence, law4Standard, isHeroEntry } from "../law4.js";
import { protectAppearance, stripAppearanceWords } from "../law1.js";

// ── the branch, lifted verbatim from server.js's resume `else` ──────────────
function recoverLaw4(storedBook, { childAge, law4Variant } = {}) {
  const plan = storedBook?.scenePlan;
  const hasCastLooks = Array.isArray(plan?.cast) && plan.cast.some(c => c?.look);
  if (storedBook?.law4) return { law4: storedBook.law4, how: "declared" };
  if (hasCastLooks) return { law4: law4Standard(childAge, law4Variant || "narrow"), how: "inferred" };
  return { law4: null, how: "absent" };
}

const MOTHER_LOOK = "His mother has wavy dark hair, a lavender cardigan, and soft gray trousers.";

// A wizard book as stored BEFORE the law4 field existed — the 411e67a3 shape.
const legacyWizard = {
  scenePlan: {
    places: [{ id: "park", name: "הפארק", look: "a green park" }],
    cast: [
      { id: "mother", nameInStory: "אמא", look: MOTHER_LOOK },
      { id: "teddy", nameInStory: "הדובי", look: "A honey-brown plush bear." },
    ],
  },
  pages: Array.from({ length: 12 }, (_, i) => ({
    text: `עמוד ${i}`, imagePrompt: `Page ${i}.`,
    characters: i === 11 ? ["teddy"] : ["mother", "teddy"],
  })),
};

// The same book as stored from today on — the standard is declared.
const declaredWizard = {
  ...legacyWizard,
  law4: law4Standard(4, "narrow"),
  law4SinglePlace: false,
};

// A template book. scenePlan comes back empty by construction.
const templateBook = {
  scenePlan: { places: [], cast: [], plot: {} },
  pages: Array.from({ length: 12 }, (_, i) => ({ text: `page ${i}`, imagePrompt: `Page ${i}.`, characters: [] })),
};

// A wizard book whose cast exists but carries no looks — nothing to splice, and
// pretending law 4 applies would print a plan built on nothing.
const lookless = {
  scenePlan: { places: [], cast: [{ id: "mother", nameInStory: "אמא" }], plot: {} },
  pages: [{ text: "x", imagePrompt: "Page 0.", characters: ["mother"] }],
};

let bad = 0;
const line = (n = 78) => "=".repeat(n);
const ok = (c, label, extra = "") => { if (!c) bad++; console.log(`${c ? "✓" : "✗"}  ${label}${extra ? ` — ${extra}` : ""}`); };

console.log(line());
console.log("1. החלטת ההמשך — חוק 4 חייב לשרוד ריצה חוזרת");
console.log(line());
{
  const r = recoverLaw4(declaredWizard, { childAge: 4 });
  ok(r.law4 !== null && r.how === "declared", "ספר אשף עם תקן מוכרז — נקרא מההכרזה", r.how);
}
{
  const r = recoverLaw4(legacyWizard, { childAge: 4 });
  ok(r.law4 !== null && r.how === "inferred", "ספר אשף ישן בלי הכרזה — משוחזר מהקאסט", r.how);
}
{
  const r = recoverLaw4(templateBook, { childAge: 4 });
  ok(r.law4 === null && r.how === "absent", "ספר תבנית — חוק 4 נשאר כבוי, כמו שצריך", r.how);
}
{
  const r = recoverLaw4(lookless, { childAge: 4 });
  ok(r.law4 === null, "קאסט בלי מראה — אין מה להדביק, נשאר כבוי", r.how);
}
{
  // The old behaviour, written down so the regression is recognisable: before
  // the fix the resume branch did not exist and law4 was null for everyone.
  const before = null;
  ok(before === null, "התיעוד של התקלה: לפני התיקון כל ריצה חוזרת קיבלה null");
}

console.log(`\n${line()}`);
console.log("2. מה באמת מודבק — התוצאה, לא ההחלטה");
console.log(line());
for (const [name, bookObj] of [["אשף מוכרז", declaredWizard], ["אשף ישן", legacyWizard]]) {
  const { law4 } = recoverLaw4(bookObj, { childAge: 4 });
  const s9 = law4 ? castLookSentence(bookObj, 9, protectAppearance, "נועם") : "";
  ok(s9.includes("lavender cardigan") && s9.includes("soft gray trousers"),
    `${name}: עמ' 9 מקבל את התלבושת הקבועה של אמא`);
  const s11 = law4 ? castLookSentence(bookObj, 11, protectAppearance, "נועם") : "";
  ok(!s11.includes("lavender cardigan"),
    `${name}: עמ' 11 — אמא לא על העמוד, לא מודבקת`);
}
{
  const { law4 } = recoverLaw4(templateBook, { childAge: 4 });
  const s = law4 ? castLookSentence(templateBook, 0, protectAppearance, "נועם") : "";
  ok(s === "", "ספר תבנית: שום דבר לא מודבק");
}
{
  // The one that matters: EVERY page the mother stands on gets the identical
  // sentence. A fixed outfit that is fixed on eleven pages out of twelve is
  // the bug, not the fix.
  const { law4 } = recoverLaw4(legacyWizard, { childAge: 4 });
  const got = legacyWizard.pages.map((p, i) =>
    (p.characters.includes("mother") ? castLookSentence(legacyWizard, i, protectAppearance, "נועם") : null));
  const withMother = got.filter(s => s !== null);
  const allSame = withMother.every(s => s === withMother[0]);
  ok(withMother.length === 11 && allSame,
    "אותו משפט בדיוק בכל 11 העמודים שאמא נמצאת בהם", `${withMother.length} עמודים, זהים: ${allSame}`);
}
{
  // Law 1.3 must not be able to eat it. Structural, not grammatical: the
  // sentinels are the guarantee, so the test asserts the real markers and then
  // runs the real filter over the result. "wavy dark hair" is exactly what the
  // filter deletes when it cannot tell whose hair it is.
  const s = castLookSentence(legacyWizard, 9, protectAppearance, "נועם");
  ok(s.includes("[[keep]]") && s.includes("[[/keep]]"), "המשפט עטוף בסנטינלים של חוק 1.3");
  const after = stripAppearanceWords(s);
  ok(after.text.includes("lavender cardigan") && after.text.includes("wavy dark hair"),
    "המסנן של חוק 1.3 רץ על המשפט ולא נגע בו", `הוסר: ${after.removed.join(" | ") || "כלום"}`);
}
{
  // The hero is never in the cast, and never spliced. Re-checked here because
  // this function is the one place protected appearance text enters a prompt.
  ok(isHeroEntry({ id: "hero" }) && isHeroEntry({ id: "x", nameInStory: "נועם" }, "נועם"),
    "הגיבור מזוהה ונזרק — חור בחוק 1.3 ייסגר במבנה");
}

console.log(`\n${line()}`);
console.log("מה זה לא מוכיח: שהמאייר באמת מצייר את התלבושת שהודבקה. ההדבקה");
console.log("נמדדת כאן; האם הבגד יצא זהה בשנים-עשר האיורים — רק העין על הגיליון.");
console.log(bad === 0 ? "\n✓ כל המקרים נכונים בשני הכיוונים" : `\n✗ ${bad} כשלונות`);
process.exit(bad ? 1 : 0);
