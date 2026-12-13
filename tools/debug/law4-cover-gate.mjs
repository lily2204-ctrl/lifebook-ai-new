// The two-direction proof for the cover's own composition — owner item 3,
// 2026-12-13. No model call, no DB, free.
//
//   node tools/debug/law4-cover-gate.mjs
//
// The complaint: the cover of book 58ed6731 and its page 8 are the same drawing.
// Her ruling: "the same moment is allowed, but in a COVER composition — a
// different angle and distance from the page, the figures facing the reader,
// room for the title. And the page of that same moment gets a clearly different
// angle."
//
// The second half of that — the PAGE — is counted in director.js and proved in
// director-repetition-gates.mjs. What is proved here is the first half: that the
// cover declares which page it re-uses and where its camera stands, that both
// are counted before a single illustration is paid for, and that the
// declaration actually reaches the illustrator instead of being a field that is
// stored and forgotten.
//
// Three things in this file are there because of a specific way this could fail
// silently, and each is worth reading before changing anything:
//   · the SUBSET test (section 1). The director's gate forbids the page to reuse
//     the cover's angle by STRING COMPARISON. If the two lists drift apart, that
//     comparison can never match and the gate becomes decoration while still
//     looking like a gate.
//   · the EMPTY STRING test (section 3). Number("") is 0, and 0 is a legal page
//     index. A missing declaration read through Number() becomes "the cover is
//     page 0" — wrong, and silent.
//   · the DIRECTOR-ONLY ANGLE test (section 4). If COVER_ANGLES were just a copy
//     of all sixteen angles, every other test here would still pass. This one
//     fails unless the cover list is genuinely narrower.
import { measureLaw4, formatPlan, parseCoverPlan, coverCompositionSentence, COVER_ANGLES } from "../../law4.js";
import { ANGLES, COVER_STAGING } from "../../director.js";
import { buildBook, COVER_ANGLE, COVER_FROM } from "./_fixture-law4-book.mjs";

let fails = 0;
const ok = (c, msg) => { console.log(`  ${c ? "✓" : "✗"} ${msg}`); if (!c) fails++; };

const build = (mutate) => {
  const story = buildBook(mutate);
  return { story, m: measureLaw4(story, { childAge: 5, childName: "Maya" }) };
};
const measure = (mutate) => build(mutate).m;
const hit = (m, re) => m.failures.some(f => re.test(f));

console.log("── 0. הבסיס חייב להיות נקי ──");
const clean = measure(() => {});
ok(clean.blocking, `ספר הבסיס עובר${clean.blocking ? "" : ` — ${clean.failures.join(" | ")}`}`);
console.log("");

console.log("── 1. רשימת זוויות הכריכה היא תת-קבוצה של רשימת הבמאי ──");
// The whole director-side gate is `dpages[coverFrom].angle === story.coverAngle`.
// If a string here is not a string there, that line can never be true.
const notInAngles = Object.keys(COVER_ANGLES).filter(a => !(a in ANGLES));
ok(notInAngles.length === 0,
  `כל ${Object.keys(COVER_ANGLES).length} זוויות הכריכה קיימות ברשימת הבמאי${notInAngles.length ? ` — חסרות: ${notInAngles.join(" | ")}` : ""}`);
const labelDrift = Object.keys(COVER_ANGLES).filter(a => COVER_ANGLES[a] !== ANGLES[a]);
ok(labelDrift.length === 0,
  `וגם השם העברי זהה בשתי הרשימות${labelDrift.length ? ` — נפרד ב: ${labelDrift.join(" | ")}` : ""}`);
ok(Object.keys(COVER_ANGLES).length < Object.keys(ANGLES).length,
  `והיא צרה יותר: ${Object.keys(COVER_ANGLES).length} מתוך ${Object.keys(ANGLES).length} — כריכה נבחרת מהמדף לפי הפנים שעל השער`);
// The page must always have another angle available, or the director's gate
// would be a gate nobody can pass.
ok(Object.keys(ANGLES).length - 1 >= 12,
  `ולבמאי נשארות ${Object.keys(ANGLES).length - 1} זוויות ל-12 עמודים גם אחרי שאחת נפסלת לעמוד הכריכה`);
console.log("");

console.log("── 2. רגע הכריכה ──");
ok(hit(measure(s => { s.coverMoment = ""; }), /לא הוכרז רגע כריכה/),
  "רגע כריכה חסר נחסם — לא נופל בשקט לכריכה גנרית");
console.log("");

console.log("── 3. העמוד שהכריכה לקוחה ממנו ──");
ok(hit(measure(s => { delete s.coverFromPage; }), /הכריכה לא הצביעה על עמוד.*חסר/),
  "שדה חסר נחסם ומדווח כחסר");
// The trap: Number("") === 0, and 0 is a page. A cover that declared nothing
// would have become "the cover is page 0" — and then the director would protect
// the wrong page while the real one repeats the cover.
const blank = parseCoverPlan({ coverFromPage: "" });
ok(blank.coverFromPage === null,
  `מחרוזת ריקה אינה עמוד 0: parseCoverPlan → ${blank.coverFromPage}`);
ok(parseCoverPlan({ coverFromPage: null }).coverFromPage === null, "null אינו עמוד 0");
ok(hit(measure(s => { s.coverFromPage = ""; }), /הכריכה לא הצביעה על עמוד/),
  "ולכן גם בשער: מחרוזת ריקה נחסמת ולא מתפרשת כעמוד 0");
ok(hit(measure(s => { s.coverFromPage = 12; }), /הכריכה לא הצביעה על עמוד.*12/),
  "עמוד מחוץ לטווח נחסם, עם המספר שנכתב");
ok(hit(measure(s => { s.coverFromPage = -1; }), /הכריכה לא הצביעה על עמוד/), "מספר שלילי נחסם");
ok(hit(measure(s => { s.coverFromPage = 2.5; }), /הכריכה לא הצביעה על עמוד/), "מספר לא שלם נחסם");
ok(hit(measure(s => { s.coverFromPage = "page four"; }), /הכריכה לא הצביעה על עמוד/), "טקסט במקום מספר נחסם");
// And the other direction: a model that answers "7" instead of 7 is right.
ok(measure(s => { s.coverFromPage = "7"; }).blocking, 'מספר שנכתב כמחרוזת ("7") עובר — זה אותו עמוד');
ok(measure(s => { s.coverFromPage = 0; }).blocking, "ועמוד 0 הוא עמוד חוקי כשהוא הוכרז באמת");
console.log("");

console.log("── 4. זווית הכריכה ──");
ok(hit(measure(s => { s.coverAngle = ""; }), /זווית הכריכה אינה מהרשימה הסגורה.*חסרה/),
  "זווית חסרה נחסמת");
ok(hit(measure(s => { s.coverAngle = "from the side a bit"; }), /זווית הכריכה אינה מהרשימה הסגורה.*from the side a bit/),
  "זווית שאינה ברשימה נחסמת, עם המילים שנכתבו");
// The discriminating one: an angle the DIRECTOR is allowed to use on a page and
// the cover is not. If COVER_ANGLES were a copy of ANGLES this would pass and
// everything else here would still be green.
const directorOnly = Object.keys(ANGLES).filter(a => !(a in COVER_ANGLES));
ok(directorOnly.length > 0, `יש זוויות שמותרות לעמוד ואסורות לכריכה: ${directorOnly.length}`);
ok(hit(measure(s => { s.coverAngle = directorOnly[0]; }), /זווית הכריכה אינה מהרשימה הסגורה/),
  `זווית של הבמאי שאינה מתאימה לכריכה נחסמת: "${directorOnly[0]}"`);
// Case folding, and it has to be the folding that decides: unfolded, this string
// is not a key of COVER_ANGLES and the gate fires.
const CAPS = COVER_ANGLE.toUpperCase();
ok(!(CAPS in COVER_ANGLES), "(ולראיה: אותה זווית באותיות גדולות אינה מפתח ברשימה)");
ok(measure(s => { s.coverAngle = CAPS; }).blocking, "אות גדולה וקטנה הן אותה זווית — הנרמול הוא שעובד כאן");
ok(parseCoverPlan({ coverAngle: `  ${CAPS}  ` }).coverAngle === COVER_ANGLE,
  "parseCoverPlan מנרמל רווחים ואותיות");
console.log("");

console.log("── 5. ההצהרה מגיעה לאיור, לא רק לדוח ──");
// A declared, counted, printed field that never reaches the illustrator measures
// nothing — the standing rule, applied to the cover.
const sent = coverCompositionSentence(buildBook());
ok(sent.includes(COVER_ANGLE), `המשפט שנשלח נושא את הזווית שהוכרזה: "${COVER_ANGLE}"`);
ok(sent.toLowerCase().includes(COVER_STAGING),
  `ונושא את העמדת הכריכה במילים של הבמאי — "${COVER_STAGING}" — שאסורה בכל עמוד בספר`);
ok(/upper third/i.test(sent) && /title/i.test(sent), "ומבקש שליש עליון פנוי לכותרת");
ok(!/hair|eyes|skin|face shape|freckle/i.test(sent), "ואין בו מילת מראה אחת — חוק 1.3");
ok(coverCompositionSentence(buildBook(s => { s.coverAngle = "something made up"; })) === "",
  "בלי זווית חוקית המשפט ריק — המנוע לא ממציא מצלמה שהכותב לא בחר");
console.log("");

console.log("── 6. הכריכה נראית בדוח, לא רק בכשל ──");
const { story, m } = build(() => {});
const report = formatPlan(story, m);
ok(/הכריכה — אותו רגע, קומפוזיציה אחרת/.test(report), "בלוק הכריכה מודפס בתוכנית");
ok(new RegExp(`העמוד: עמ' ${COVER_FROM}`).test(report), `והוא מראה מאיזה עמוד: עמ' ${COVER_FROM}`);
ok(report.includes(COVER_ANGLES[COVER_ANGLE]), `והזווית בעברית: ${COVER_ANGLES[COVER_ANGLE]}`);
ok(report.includes(COVER_ANGLE), "ואת המשפט המלא שנשלח לאיור, מילה במילה");
ok(new RegExp(`עמ' {0,2}${COVER_FROM} \\|.*הרגע של הכריכה`).test(report),
  "ושורת העמוד עצמה מסומנת כרגע של הכריכה, כדי שהזוג ייראה כזוג");
ok(m.counts.coverFromPage === COVER_FROM && m.counts.coverAngle === COVER_ANGLE,
  `counts נושא את ההצהרה: עמ' ${m.counts.coverFromPage}, זווית "${m.counts.coverAngle}"`);
ok(new RegExp(`שער חוק 4: עובר.*כריכה מעמ' ${COVER_FROM}`).test(report),
  "ושורת המעבר מזכירה את עמוד הכריכה");
// A book that FAILED must not print a half-true cover line.
const bad = build(s => { s.coverAngle = "nope"; });
ok(/לא ברשימת זוויות הכריכה/.test(formatPlan(bad.story, bad.m)),
  "ובספר עם זווית פסולה הדוח אומר זאת במקום להדפיס אותה כאילו היא תקינה");

console.log("");
console.log(fails === 0 ? "✓ שער הכריכה הוכח בשני הכיוונים" : `✗ ${fails} בדיקות נכשלו`);
process.exit(fails === 0 ? 0 : 1);
