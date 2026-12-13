// The two-direction proof for the similarity-gate fix. No model call, free.
//
//   node tools/debug/overlap-both-directions.mjs
//
// Direction 1 — the number must FALL where the shared words are injection.
// Direction 2 — the number must STAY HIGH where two prompts really do describe
// one scene in different words. Without direction 2 the fix is not a fix, it is
// a silencer.
//
// Every case is built from the real injected spans of book 58ed6731, so the
// test exercises the same strings production produces.
import { scoreImagePrompts, sceneOnly, pairOverlap } from "../../composition-gate.js";

const KEEP = "\u2063[[keep]]The same animal appears on every page of this book and looks exactly the same every time: Pip is a plump black kitten, a little bigger than the young storybook heroine's two hands together, with a white bib, white front paws, and a white tail tip. Draw it clearly and large enough to be found easily on a printed page — it is a character in the pictures, not a tiny detail. It never has the hero's face.[[/keep]]\u2063";
const OUTFIT = "The hero is wearing a peach short-sleeved shirt, denim overalls, and cream sneakers.";
const dress = (scene, hands) => `${scene} ${KEEP}. ${OUTFIT} The hero's hands are ${hands}.`;

// Two genuinely DIFFERENT scenes, each wearing the full injected furniture.
const DIFF_A = "Medium shot, on a tilted diagonal. On the kitchen table, the little whale has a row of short blue waves and one tall wave climbing almost to the edge of the notebook page. The young heroine follows the rising stroke with the blue pencil while her mother's just-emptied hand drifts back toward the pencil cup.";
const DIFF_B = "Wide establishing shot, from across the space. A gardener wheels a barrow heaped with cut stems along the flower beds, and a big dog stretches its lead at the bend in the gravel path.";

// Two prompts that really are ONE scene, written in different words. No shared
// injection beyond what both carry anyway — the overlap here is scene overlap.
const SAME_A = "Wide establishing shot, from high above. The finished purple whale fills the courtyard square, its tail touching the red chalk flower. The heroine and the older boy sit together inside the belly with their legs stretched out, and the chalk box rests by the flower.";
const SAME_B = "Medium shot, from one side. Seen from the courtyard paving, the two children are sitting inside the belly of the big purple chalk whale, legs out in front of them, the chalk box and the red flower just beyond the tail.";

// The HARD case, and the one that decides the threshold: two pages that are
// genuinely different moments but share a room and its furniture. This is
// legitimate continuity and must stay below the line. Taken verbatim from
// pages 2 and 3 of book 58ed6731 — real text, not invented, because a
// threshold calibrated on invented prose proves nothing about real books.
const CONT_A = "Wide establishing shot, from across the space, the hero small inside a large world. The warm wooden floor of the art room lies bare between the two jagged halves of the drawing board. One half lies by the wall; the other is marooned in the middle of the floor. The young storybook heroine stands at its edge with arms spread, one hand already reaching beyond the broken edge. The closed notebook lies on the low chair. By the back wall, a grown-up gathers a row of paint trays into a stack. Pip rises on hind paws beside the low chair, testing the overhanging corner of the notebook with one paw.";
const CONT_B = "Medium shot, past a second character standing in the foreground, the hero beyond them. The older boy stops in the art room beside the jagged edge of the board, with the blue chalk pointing at the floor. The young storybook heroine lifts the closed notebook clear of the low chair and looks up at him. Neither piece of board has a mark on it; a strip of bare floor separates the blue chalk from the notebook. Pip lands on the chair just as the notebook leaves it and looks up from the empty seat.";

// The pair the owner stopped the book on: pages 10 and 11 of 58ed6731, verbatim.
// This is the case that must fire. Copied in rather than fetched so the proof
// runs offline and so the text can never drift out from under the threshold.
const OWNER_A = "Medium shot, on a tilted diagonal. On the kitchen table, the little whale has a row of short blue waves and one tall wave climbing almost to the edge of the notebook page. The young storybook heroine follows the rising stroke with the blue pencil while her mother's just-emptied hand drifts back toward the pencil cup. The pale refrigerator waits a few steps away. Pip stretches up from the kitchen chair with both front paws on the table edge, waiting for the hands to leave the notebook.";
const OWNER_B = "Full-body shot, from below, looking up at the hero. The freed notebook page hangs on the pale kitchen refrigerator, its torn edge still ragged and its little whale surrounded by blue waves. One magnet is already in place. The young storybook heroine presses the second magnet onto the opposite corner as her mother bends and nestles cheek to cheek. The drawing hangs between the two magnets, free along the bottom. On the kitchen table beside the pencil cup, Pip finally curls up on the open notebook, tucking the white tail tip over both front paws. This is the page where that animal's own small story is resolved: While the whale drawing goes up on the refrigerator, Pip climbs onto the notebook left open on the kitchen table and curls up across the blank pages.";

const cases = [
  ["שתי סצנות שונות, שתיהן עטופות בהזרקה", dress(DIFF_A, "drawing the tall blue wave"), dress(DIFF_B, "empty and relaxed")],
  ["רצף לגיטימי: אותו חדר, רגע אחר (עמ' 2 ו-3 האמיתיים)", dress(CONT_A, "stretching apart over the board"), dress(CONT_B, "lifting the closed notebook off the chair")],
  ["הזוג שהבעלים עצרה עליו: עמ' 10 ו-11 האמיתיים", dress(OWNER_A, "drawing the tall blue wave with one hand and keeping the page flat with the other"), dress(OWNER_B, "pressing the second magnet onto the paper with one hand and letting the other hang loose")],
  ["אותה סצנה בדיוק, במילים אחרות",        dress(SAME_A, "resting open on the paving"), dress(SAME_B, "resting open beside the hips")],
  ["אותה סצנה, אותן מילים ממש",            dress(SAME_A, "resting open on the paving"), dress(SAME_A, "resting open on the paving")],
];

let fails = 0;
const ok = (c, msg) => { console.log(`  ${c ? "✓" : "✗"} ${msg}`); if (!c) fails++; };

console.log(`── כיוון 1 ו-2: הציון על ${cases.length} זוגות ──`);
const got = {};
for (const [label, a, b] of cases) {
  const before = pairOverlap(a, b, { raw: true });
  const after = pairOverlap(a, b);
  got[label] = after;
  console.log(`\n  ${label}`);
  console.log(`     עם ההזרקה בספירה: ${Math.round(before * 100)}%`);
  console.log(`     בלי ההזרקה:       ${Math.round(after * 100)}%`);
}
console.log("");

const DIFFERENT = got["שתי סצנות שונות, שתיהן עטופות בהזרקה"];
const CONTINUITY = got["רצף לגיטימי: אותו חדר, רגע אחר (עמ' 2 ו-3 האמיתיים)"];
const OWNER = got["הזוג שהבעלים עצרה עליו: עמ' 10 ו-11 האמיתיים"];
const SAME = got["אותה סצנה בדיוק, במילים אחרות"];
const IDENTICAL = got["אותה סצנה, אותן מילים ממש"];

const rawDiff = pairOverlap(cases[0][1], cases[0][2], { raw: true });
ok(rawDiff > DIFFERENT + 0.15,
  `כיוון 1 — על שתי סצנות שונות הציון צנח בזכות הניקוי (${Math.round(rawDiff * 100)}% → ${Math.round(DIFFERENT * 100)}%)`);
ok(SAME > DIFFERENT + 0.2,
  `כיוון 2 — אותה סצנה עדיין גבוהה בהרבה משתי סצנות שונות (${Math.round(SAME * 100)}% מול ${Math.round(DIFFERENT * 100)}%)`);
ok(IDENTICAL > 0.95, `זהות מלאה מגיעה ל-${Math.round(IDENTICAL * 100)}% (לא נחנקה על ידי הניקוי)`);
ok(sceneOnly(KEEP).trim() === "", "בלוק העקביות נמחק במלואו");
ok(!sceneOnly(dress(DIFF_A, "x")).includes("peach"), "משפט הלבוש נמחק");
ok(!sceneOnly(dress(DIFF_A, "x")).toLowerCase().includes("hands are"), "משפט הידיים נמחק");
ok(sceneOnly(dress(DIFF_A, "x")).includes("tall wave"), "טקסט הסצנה עצמו נשאר שלם");

console.log("");
console.log("── היכן הסף, על ארבע האוכלוסיות ──");
console.log(`  סצנות שונות ${(DIFFERENT * 100).toFixed(1)}%  <  רצף לגיטימי ${(CONTINUITY * 100).toFixed(1)}%  <  הזוג של הבעלים ${(OWNER * 100).toFixed(1)}%  <  אותה סצנה ${(SAME * 100).toFixed(1)}%`);
ok(OWNER > CONTINUITY, `הזוג שהבעלים זיהתה גבוה מרצף לגיטימי (${(OWNER * 100).toFixed(1)}% > ${(CONTINUITY * 100).toFixed(1)}%) — יש בכלל מקום לסף`);
ok(OWNER - CONTINUITY < 0.1,
  `המרווח בין השניים צר: ${((OWNER - CONTINUITY) * 100).toFixed(1)} נקודות. הסף דק, ולכן השער מדווח ואינו חוסם`);

// What the gate does with each population, through its real entry point.
const fire = (a, b) => scoreImagePrompts([{ imagePrompt: a }, { imagePrompt: b }])
  .reasons.some(r => /the same scene/.test(r));
ok(fire(cases[3][1], cases[3][2]), "השער יורה על הזוג שהוא באמת אותה סצנה");
ok(fire(cases[2][1], cases[2][2]), "השער יורה על עמ' 10 ו-11 — הזוג שדחיתי בטעות");
ok(!fire(cases[0][1], cases[0][2]), "השער שותק על שתי סצנות שונות שעטופות באותה הזרקה");
ok(!fire(cases[1][1], cases[1][2]), "השער שותק על רצף לגיטימי באותו חדר");

// The honest limit, asserted so it is never forgotten: pages 0 and 6 of the
// same book are the owner's clearest pair by eye and the LOWEST of all 66 by
// word overlap. A gate that is believed beyond its reach is the 72% mistake
// again, pointing the other way.
const EYE_A = "Close-up, very close to a detail in the foreground. On the public garden bench, the young storybook heroine props the open notebook on one knee. The tip of one little finger just fits inside the penciled whale. Pip stands on the next bench slat with one white paw raised toward the notebook.";
const EYE_B = "Full-body shot, from down at ground level. The red chalk flower touches a stone joint at the edge of the courtyard square. Beside it, her mother lifts the chalk-box lid and the young storybook heroine pinches a purple stick from the row of colors. Pip creeps around the chalk box toward the notebook.";
console.log("");
console.log("── הגבול הכתוב בפירוש ──");
console.log(`  עמ' 0 ו-6, הזוג הברור ביותר לעין: ${(pairOverlap(dress(EYE_A, "x"), dress(EYE_B, "y")) * 100).toFixed(1)}% בלבד`);
ok(!fire(dress(EYE_A, "x"), dress(EYE_B, "y")),
  "השער לא מוצא את 0 ו-6 — ולא אמור. חזרה על תמונה נמדדת בספירות הבמאי ובהשוואת התמונות, לא במילים");

console.log("");
console.log(fails === 0 ? "✓ שני הכיוונים עוברים" : `✗ ${fails} בדיקות נכשלו`);
process.exit(fails === 0 ? 0 : 1);
