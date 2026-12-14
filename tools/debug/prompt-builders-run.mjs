// Every prompt builder is actually CALLED here — 2026-12-14. Free: no model
// call, no network, no DB.
//
//   node tools/debug/prompt-builders-run.mjs
//
// WHY THIS EXISTS, and it is the cheapest test in the repo. On 2026-12-14 the
// end-to-end run produced a book whose art director never ran. The log said:
//
//     STEP 2c — the art director threw and was skipped: MAX_SAME_DEED is not defined
//
// director.js quotes MAX_SAME_DEED inside the prompt template, and the import
// line above it brought in DEEDS and nothing else. So buildDirectorPrompt threw
// ReferenceError on its FIRST line of work, every time, for every book.
//
// Nothing caught it, and the reasons are worth naming because they are general:
//   · the gate suites import MAX_SAME_DEED from law4.js themselves and test
//     measureDirection. A measurement function and a prompt builder are
//     different code, and only one of them was being run.
//   · `node --check` parses; it does not resolve names. A free identifier in a
//     template literal is legal syntax and a runtime error.
//   · the failure was inside a try/catch that is RIGHT to exist — a director
//     that throws should cost a book plainer pictures, not the whole book — so
//     the only evidence was one console.warn in a log nobody greps.
//
// A builder that is never called in a test is untested code sitting in the money
// path. This file calls each of them once, on a complete book, and asserts the
// result is a non-trivial string. It cannot judge whether a prompt is GOOD. It
// only proves every one of them runs, which is the exact thing that was false.
import {
  buildDirectorPrompt, directorRules, parseDirection, measureDirection, formatDirection,
} from "../../director.js";
import {
  law4Standard, law4Rules, measureLaw4, formatPlan,
  coverCompositionSentence, castLookSentence, parseCoverPlan, parsePagePlan,
} from "../../law4.js";
import { buildBook } from "./_fixture-law4-book.mjs";

let fails = 0;
const ok = (c, msg) => { console.log(`  ${c ? "✓" : "✗"} ${msg}`); if (!c) fails++; };

const story = buildBook();
const AGE = 5;

console.log("── כל בונה פרומפט נקרא באמת, על ספר שלם ──");

// Each is wrapped so a ReferenceError is reported as a FAILED CHECK with its
// message, not as a stack trace that aborts the file before the later builders
// get their turn. The 2026-12-14 bug was exactly a ReferenceError.
const built = {};
const call = (name, min, fn) => {
  try {
    const out = fn();
    const s = typeof out === "string" ? out : JSON.stringify(out);
    ok(s.length >= min, `${name} → ${s.length} תווים`);
    built[name] = s;
    return out;
  } catch (e) {
    ok(false, `${name} → נזרק: ${e.message}`);
    return null;
  }
};

call("buildDirectorPrompt", 2000, () => buildDirectorPrompt(story, { childGender: "בת" }));
call("directorRules", 2000, () => directorRules({ childGender: "בת", story }));
call("law4Rules", 1000, () => law4Rules({ childAge: AGE, standard: law4Standard(AGE) }));
// The one-place arm is a SECOND template with its own interpolations, reached
// only when the customer asks for a single place. It ships unexercised
// otherwise — the same condition the director prompt was in.
call("law4Rules (מקום יחיד)", 500, () =>
  law4Rules({ childAge: AGE, standard: law4Standard(AGE), singlePlaceRequested: true }));
call("coverCompositionSentence", 200, () => coverCompositionSentence(story));
call("castLookSentence", 20, () => castLookSentence(story, 0, s => s, "Maya"));
console.log("");

// A builder can also "succeed" by rendering the word undefined into the prompt,
// which is worse than throwing: it ships. The director prompt quotes
// MAX_SAME_DEED, the closed lists and the cast, so a missing import that
// happened to be a property read rather than a bare identifier would land here.
console.log("── ושום פרומפט לא מכיל undefined / NaN / [object Object] ──");
for (const [name, p] of Object.entries(built))
  for (const bad of ["undefined", "NaN", "[object Object]"])
    ok(!p.includes(bad), `${name}: אין "${bad}"`);
console.log("");

// And the numbers the bug was about: the caps are quoted in the prompt as
// digits, so a silent import failure that returned a default instead of
// throwing would still be caught.
console.log("── והמספרים הסגורים באמת מופיעים בפרומפט הבמאי ──");
const dp = built["buildDirectorPrompt"] || "";
ok(/no more than 3 pages|at most 3|3 pages/i.test(dp) || dp.includes(" 3 "),
  "תקרת הפעולה החוזרת מצוטטת בפרומפט");
ok(dp.includes("everyone facing the reader"),
  "העמדת הכריכה השמורה מצוטטת מילה במילה — אותו נוסח כמו בחוק 4");
ok((built["coverCompositionSentence"] || "").includes("everyone facing the reader"),
  "ואותו נוסח בדיוק יוצא גם מ-coverCompositionSentence");
console.log("");

// The round trip, so the builders are shown to produce something the parsers
// and the gates accept rather than merely something long.
console.log("── המדידות והדוחות רצים על אותו ספר ──");
// `blocking` reads as "would block" and means the opposite: both measurement
// functions set `blocking: failures.length === 0`, i.e. TRUE when the book is
// clean. Asserted in both directions below so the name cannot mislead the next
// reader into writing a check that passes on a failing book.
const m4 = measureLaw4(story, { childAge: AGE, childName: "Maya" });
ok(m4.blocking,
  `measureLaw4 עובר${(m4.failures || []).length ? ` — ${m4.failures.join(" | ")}` : ""}`);
call("formatPlan", 200, () => formatPlan(story, m4));
ok(parseCoverPlan(story).coverFromPage !== null, "parseCoverPlan מחזיר עמוד");
ok(parsePagePlan(story.pages[0]).deed, "parsePagePlan מחזיר פעולה");

const empty = parseDirection({ pages: [] });
const md = call("measureDirection (תוכנית ריקה)", 2, () => measureDirection(story, empty));
if (md) {
  ok(Array.isArray(md.failures), `measureDirection מחזיר ${md.failures.length} כשלים על תוכנית ריקה`);
  ok(md.blocking === false, "ותוכנית ריקה אכן לא עוברת");
  call("formatDirection", 100, () => formatDirection(story, empty, md));
}

console.log("");
console.log(fails === 0 ? "✓ כל בוני הפרומפטים רצים" : `✗ ${fails} בדיקות נכשלו`);
process.exit(fails === 0 ? 0 : 1);
