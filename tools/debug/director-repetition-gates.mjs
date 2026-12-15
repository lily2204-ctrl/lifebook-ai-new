// The two-direction proof for the repetition gates added to director.js on
// 2026-12-13. No model call, no DB, free.
//
//   node tools/debug/director-repetition-gates.mjs
//
// Every gate is proved twice: it must FIRE on a plan that breaks it, and it
// must STAY QUIET on a plan that does not. A gate proved in one direction only
// is either a gate that blocks everything or a gate that blocks nothing, and
// from the outside the two look the same.
//
// The baseline plan below is therefore asserted clean first. If the baseline
// ever stops being clean, every "fires" test below becomes meaningless — it
// would be passing on the baseline's own failure — so that assertion runs
// before all the others and is counted like any other.
//
// The DEED is not tested here. It is declared by the WRITER and measured in
// law4.js — see tools/debug/law4-deed-gate.mjs for its own two-direction proof,
// and the DEEDS import at the top of director.js for why it lives there. What
// IS tested here is the one place the director reads it: the every-pair
// combination rule, which needs the deed and the pose and the cast together.
import {
  measureDirection, parseDirection, ANGLES, DEEDS, STAGINGS, POSES,
  COVER_STAGING, sameObject, normaliseObject, sameSpot, normaliseSpot,
  MAX_SAME_OBJECT, MAX_SAME_STAGING, MAX_SAME_POSE,
  MAX_CONSECUTIVE_PLACE,
} from "../../director.js";
import { MAX_SAME_DEED, MAX_SAME_SPOT_AND_POSE, COVER_ANGLES } from "../../law4.js";

let fails = 0;
const ok = (c, msg) => { console.log(`  ${c ? "✓" : "✗"} ${msg}`); if (!c) fails++; };

const A = Object.keys(ANGLES);          // 16 angles
const PLACES = ["bedroom", "kitchen", "garden", "street", "classroom", "beach"];

// ── the baseline: twelve pages that break nothing ──────────────────────────
// Angles 0–11 of the sixteen, all distinct. Actions, stagings and poses cycled
// at periods chosen so no cap is reached and no two neighbours share a staging.
// Places change every two pages, so the longest run is 2.
// Places change every two pages, so the longest run is 2 and the run gate has
// headroom in both directions.
const BASE_PLACES = Array.from({ length: 12 }, (_, i) => PLACES[Math.floor(i / 2)]);

// The twelve deeds the WRITER declared. They sit on story.pages, not on the
// director's pages, because that is where the engine puts them.
const DEED = ["discovering", "running", "showing", "hiding", "startled", "laughing",
              "making", "drawing", "waiting", "searching", "climbing", "giving"];

// And the twelve spots, also the writer's — added 2026-12-14 with the spot+pose
// cap. ONE spot per place, shared by both of that place's pages, on purpose:
// the thing the new gate has to get right is that two pages at the same spot are
// FINE as long as the bodies differ, and a fixture with twelve distinct spots
// could never show it. With the baseline's twelve distinct poses every
// (spot, pose) group here holds one page — except the cover's, which joins page
// 4 and makes two. Exactly at the cap, so the baseline passes, and one more page
// joining a group is what the "fires" tests below do.
const SPOT = ["the bed", "the bed", "the table", "the table", "the gate", "the gate",
              "the kerb", "the kerb", "the desk", "the desk", "the pier", "the pier"];

// The cover's angle. Taken from law 4's COVER list rather than from the
// director's sixteen, because a cover angle law 4 would have rejected makes this
// whole fixture a book that never reaches the director — and then the cover
// checks below are proving a gate on a book that cannot exist. The subset
// relationship itself is proved in law4-cover-gate.mjs; asserted here as well,
// in section 11, so the fixture cannot drift silently.
const COVER_ANGLE = Object.keys(COVER_ANGLES).at(-1);

const story = {
  coverFromPage: 4,
  coverAngle: COVER_ANGLE,
  // The older gates measure against the scene plan, so the fixture has to carry
  // one. Without it the baseline fails on dangling characters and missing
  // Hebrew place names, and every "stays quiet" test below becomes a lie.
  scenePlan: {
    cast: [
      { id: "hero", nameInStory: "Maya" },
      { id: "mum", nameInStory: "Mum" },
    ],
    places: PLACES.map(p => ({ id: p, name: p })),
  },
  // The text has to NAME whoever the director puts in the frame — an existing
  // gate checks that a character the director placed on every page is actually
  // in the story. Odd pages are the ones the baseline gives to Mum.
  pages: Array.from({ length: 12 }, (_, i) => ({
    text: `Maya did something on page ${i}.${i % 2 ? " Mum was there too." : ""}`,
    place: BASE_PLACES[i],
    spot: SPOT[i],
    deed: DEED[i],
  })),
};

const STG = ["face to face", "side by side", "the hero alone", "an adult bending over the hero",
             "the hero small in a large world", "an object large in the foreground",
             "a group gathered around the hero", "the hero following someone ahead",
             "two figures far apart across the frame", "the hero high and someone below",
             "someone entering the frame from the edge", "the hero in a doorway or gap"];
const PSE = ["sitting", "standing", "kneeling", "crouching", "lying", "walking",
             "running", "reaching", "leaning", "climbing", "jumping", "turning"];
const OBJ = ["a kite", "a torch", "a wooden box", "a ladder", "a blue bucket", "a kettle",
             "a paper boat", "a jar of beads", "a garden spade", "a tin whistle",
             "a woollen hat", "a stepladder"];

const basePages = Array.from({ length: 12 }, (_, i) => ({
  angle: A[i],
  mainObject: OBJ[i],
  staging: STG[i],
  heroPose: PSE[i],
  light: i === 7 ? "night" : "bright day",
  scene: `scene ${i}`,
  hands: "empty and relaxed",
  backgroundLife: i < 10 ? "two neighbours carrying a rolled carpet between them" : "",
  backgroundLifeScale: i < 10 ? (i < 8 ? "large" : "small") : "",
  // The KIND (2026-12-14): cycled over four so no kind exceeds its cap of
  // three. The kind gate's own two-direction proof lives in dump-director.mjs;
  // here it only has to keep the baseline clean.
  backgroundLifeKind: i < 10
    ? ["children playing", "a family together", "a dog or a cat", "birds"][i % 4]
    : "",
  characters: i % 2 ? ["hero", "mum"] : ["hero"],
  sideStory: `the kitten edges toward the ${i}`,
  imagination: i === 6,
  imaginationDetail: i === 6 ? "the chalk wave rises into real water" : "",
}));

const basePlaceNamesHe = Object.fromEntries(PLACES.map((p, i) => [p, `מקום ${i}`]));

const baseSide = {
  name: "Pip the kitten", nameHe: "פיפ", look: "a plump black kitten with a white bib",
  wants: "to sleep on the open notebook", resolvedOnPage: 10,
  ending: "Pip finally curls up on the notebook",
};

const plan = (mutate = () => {}) => {
  const d = {
    sideStory: { ...baseSide },
    placeNamesHe: { ...basePlaceNamesHe },
    pages: basePages.map(p => ({ ...p, characters: [...p.characters] })),
  };
  const s = { ...story, pages: story.pages.map(p => ({ ...p })) };
  mutate(d, s);
  return measureDirection(s, parseDirection(d));
};

// Rewrite the whole place column rather than patching entries: patching ran
// into the baseline's own values and silently produced a different run length
// than the test name claimed.
const places = (...list) => (d, s) => list.forEach((pl, i) => { s.pages[i].place = pl; });

// Does any failure line mention this? Matching on the Hebrew the gate actually
// prints, so a renamed message breaks the test instead of silently passing it.
const hit = (m, re) => m.failures.some(f => re.test(f));

console.log("── 0. הבסיס חייב להיות נקי, אחרת כל שאר הבדיקות חסרות משמעות ──");
const clean = plan();
ok(clean.blocking, `תוכנית הבסיס עוברת${clean.blocking ? "" : ` — ${clean.failures.join(" | ")}`}`);
console.log("");

console.log("── 1. אוצר המילים הסגור ──");
ok(hit(plan(d => { d.pages[5].staging = ""; }), /עמודים בלי העמדה/), "העמדה חסרה נתפסת");
ok(hit(plan(d => { d.pages[5].staging = "vibing"; }), /העמדה שאינם ברשימה/),
  "העמדה שאינה ברשימה נתפסת");
ok(hit(plan(d => { d.pages[5].heroPose = "floating"; }), /תנוחת הגיבור שאינם ברשימה/),
  "תנוחה שאינה ברשימה נתפסת");
ok(hit(plan(d => { d.pages[2].mainObject = ""; }), /עמודים בלי חפץ מרכזי.*עמ' 2/),
  "חפץ מרכזי חסר נתפס");
// Direction 2: a model answering in a different case must NOT be treated as a
// new value — that is how a cap gets walked around without breaking a rule.
//
// The split is what makes this a real test. Page 0 of the baseline is already
// "sitting"; pages 1–4 are set to "Sitting". Folded, that is one group of five
// and the cap of four fires. Unfolded, it is a four and a one and NOTHING
// fires. So the assertion passes only if the case-folding is doing the work —
// an earlier version of this test used five identical capitals and would have
// passed either way.
const cased = plan(d => { [1, 2, 3, 4].forEach(i => { d.pages[i].heroPose = "Sitting"; }); });
ok(hit(cased, /תנוחת הגיבור חוזר ביותר מ-4/),
  '"Sitting" ב-4 עמודים ועוד "sitting" אחד נספרים כחמישה, לא כ-4+1');
console.log("");

// The deed's own cap is law 4's and is proved in tools/debug/law4-deed-gate.mjs.
// What is asserted here is only that the director does NOT report it a second
// time: one defect must produce one failure line, and a director sent back for
// a deed it cannot change would loop forever.
console.log("── 2. הפעולה היא של הכותב, והבמאי אינו סופר אותה שוב ──");
const sameDeed = plan((d, s) => { [0, 1, 2, 3, 4].forEach(i => { s.pages[i].deed = "opening"; }); });
ok(!hit(sameDeed, /פעולה מרכזית חוזר/),
  "חמישה עמודים עם אותה פעולה אינם מייצרים שורת כשל בשער הבמאי — התקרה היא בחוק 4");
ok(!hit(plan((d, s) => { s.pages[3].deed = ""; }), /בלי פעולה/),
  "פעולה חסרה אינה מדווחת פעמיים — חוק 4 תופס אותה");
console.log("");

console.log(`── 3. תקרת החפץ המרכזי (${MAX_SAME_OBJECT}), והאיות שמתחמק ממנה ──`);
ok(!hit(plan(d => { ["the notebook", "notebook", "open notebook"].forEach((o, i) => { d.pages[i].mainObject = o; }); }), /חפץ מרכזי חוזר/),
  "שלושה איותים של אותו חפץ עוברים");
// The real failure from book 58ed6731: one object, four spellings, cap of three
// never reached. This is the case her second addition was written for.
const notebook = plan(d => {
  ["the notebook", "open notebook", "notebook page", "her notebook"].forEach((o, i) => { d.pages[i].mainObject = o; });
});
ok(hit(notebook, /חפץ מרכזי חוזר ביותר מ-3/), "ארבעה איותים של 'מחברת' נספרים כחפץ אחד ונחסמים");
ok(notebook.failures.some(f => /the notebook \/ open notebook \/ notebook page \/ her notebook/.test(f)),
  "הדיווח מראה את כל ארבעת האיותים, כדי שהספירה תהיה נראית ולא נסתרת");
ok(sameObject("the notebook", "notebook page") && sameObject("her notebook", "the notebooks"),
  "sameObject מאחד ריבוי, יידוע ושייכות");
ok(!sameObject("cat", "catalogue") && !sameObject("a kite", "a torch"),
  "sameObject לא מאחד מילים שונות שחולקות תחילית");
ok(normaliseObject("The Notebooks!") === "notebook", `נרמול: "The Notebooks!" → "${normaliseObject("The Notebooks!")}"`);
console.log("");

console.log(`── 4. ההעמדה: תקרה (${MAX_SAME_STAGING}) ושני עמודים רצופים ──`);
ok(!hit(plan(d => { [0, 4, 8].forEach(i => { d.pages[i].staging = "face to face"; }); }), /העמדה חוזר/),
  `${MAX_SAME_STAGING} עמודים מפוזרים עם אותה העמדה עוברים`);
ok(hit(plan(d => { [0, 4, 8, 11].forEach(i => { d.pages[i].staging = "face to face"; }); }), /העמדה חוזר ביותר מ-3/),
  `${MAX_SAME_STAGING + 1} עמודים עם אותה העמדה נחסמים`);
// This is the 9-10-11 case: three pages in a row arranged identically, in three
// different places, from three different angles.
const nine = plan(d => {
  [9, 10, 11].forEach(i => { d.pages[i].staging = "an adult bending over the hero"; });
});
ok(hit(nine, /אותה העמדה בשני עמודים רצופים.*עמ' 9 ו-10.*עמ' 10 ו-11/),
  "9–10–11 באותה העמדה נתפסים כשני זוגות רצופים — זה המקרה שהתוספת נכתבה בשבילו");
ok(!hit(plan(), /אותה העמדה בשני עמודים רצופים/), "הבסיס שותק על רצף העמדות");
console.log("");

console.log(`── 5. תקרת התנוחה (${MAX_SAME_POSE}) ──`);
ok(!hit(plan(d => { [0, 3, 6, 9].forEach(i => { d.pages[i].heroPose = "sitting"; }); }), /תנוחת הגיבור חוזר/),
  `${MAX_SAME_POSE} עמודים באותה תנוחה עוברים`);
ok(hit(plan(d => { [0, 3, 6, 9, 11].forEach(i => { d.pages[i].heroPose = "sitting"; }); }), /תנוחת הגיבור חוזר ביותר מ-4/),
  `${MAX_SAME_POSE + 1} עמודים באותה תנוחה נחסמים`);
console.log("");

console.log("── 6. הצירוף, על כל זוג ולא על שכנים — התיקון שהבעלים אישרה ──");
// Non-adjacent on purpose: pages 1 and 10 are nine pages apart. A neighbours-
// only rule, which was my first draft, finds nothing here.
// Note which object each axis is mutated on: the deed on `s` (the writer's
// page), the pose and the cast on `d` (the director's). The rule spans both, and
// a test that reached for the deed on `d` would be mutating a field that no
// longer exists and silently proving nothing.
const farPair = plan((d, s) => {
  s.pages[10].deed = s.pages[1].deed;
  d.pages[10].heroPose = d.pages[1].heroPose;
  d.pages[10].characters = [...d.pages[1].characters];
});
ok(hit(farPair, /אותה פעולה \+ אותן דמויות \+ אותה תנוחה.*עמ' 1 ו-10/),
  "זוג רחוק (1 ו-10) עם אותה פעולה, אותן דמויות ואותה תנוחה נחסם");
// Direction 2, three ways: one axis different at a time must release the pair.
ok(!hit(plan((d) => {
  d.pages[10].heroPose = d.pages[1].heroPose;
  d.pages[10].characters = [...d.pages[1].characters];
}), /אותה פעולה \+ אותן דמויות/), "אותה תנוחה ואותן דמויות אך פעולה אחרת — עובר");
ok(!hit(plan((d, s) => {
  s.pages[10].deed = s.pages[1].deed;
  d.pages[10].characters = [...d.pages[1].characters];
}), /אותה פעולה \+ אותן דמויות/), "אותה פעולה ואותן דמויות אך תנוחה אחרת — עובר");
ok(!hit(plan((d, s) => {
  s.pages[10].deed = s.pages[1].deed;
  d.pages[10].heroPose = d.pages[1].heroPose;
}), /אותה פעולה \+ אותן דמויות/), "אותה פעולה ואותה תנוחה אך דמויות אחרות — עובר");
// The set, not the order.
ok(hit(plan((d, s) => {
  s.pages[10].deed = s.pages[1].deed;
  d.pages[10].heroPose = d.pages[1].heroPose;
  d.pages[10].characters = ["mum", "hero"];
}), /עמ' 1 ו-10/), '["mum","hero"] ו-["hero","mum"] הן אותה קבוצת דמויות');
// A blank deed must not match every other blank deed. Without the guard in the
// combo loop, two empty pages with the same pose and cast would report a pair
// that is really one missing field, and 66 phantom pairs would bury the report.
ok(!hit(plan((d, s) => {
  s.pages[1].deed = ""; s.pages[10].deed = "";
  d.pages[10].heroPose = d.pages[1].heroPose;
  d.pages[10].characters = [...d.pages[1].characters];
}), /אותה פעולה \+ אותן דמויות/), "שתי פעולות ריקות אינן נחשבות לאותה פעולה");
console.log("");

console.log(`── 6b. נקודה + תנוחה (${MAX_SAME_SPOT_AND_POSE}) — ההוראה של 2026-12-14 ──`);
// Her words: "same spot + same pose — at most two pages in the book. The cover
// counts." The spot is the writer's and sits on `s`; the pose is the director's
// and sits on `d`; the cover is a third picture that is on neither.
//
// Direction 2 FIRST, because it is the whole justification for the pose being in
// the rule at all: two pages at one spot are allowed, and that is what the
// baseline already is — pages 4 and 5 are both at "the gate" in the garden.
ok(!hit(clean, /אותה נקודה \+ אותה תנוחה/),
  "שני עמודים באותה נקודה עם תנוחות שונות עוברים — הנקודה לבדה אינה נחסמת כאן");
// Pages 4 and 5 are the garden's two pages and the cover is taken from page 4,
// so giving 5 the pose of 4 makes three pictures of one spot in one body.
const spotPose = plan((d) => { d.pages[5].heroPose = d.pages[4].heroPose; });
ok(hit(spotPose, /אותה נקודה \+ אותה תנוחה ביותר מ-2/),
  "עמ' 4, עמ' 5 והכריכה באותה נקודה ובאותה תנוחה — נחסם");
ok(spotPose.failures.some(f => /עמ' 4, עמ' 5, הכריכה/.test(f)),
  "והדיווח מונה את שלוש התמונות בשמן, הכריכה בכלל זה");
ok(spotPose.failures.some(f => /בתנוחת/.test(f)), "ואומר באיזו תנוחה");
// The cover's own contribution, proved by moving it and nothing else. Pages 0
// and 1 are both at "the bed"; with one pose between them they are two pictures,
// which is legal — until the cover is taken from one of them.
const pairNoCover = plan((d) => { d.pages[1].heroPose = d.pages[0].heroPose; });
ok(!hit(pairNoCover, /אותה נקודה \+ אותה תנוחה/),
  "שני עמודים באותה נקודה ובאותה תנוחה עוברים — התקרה היא 2, לא 1");
const pairWithCover = plan((d, s) => { d.pages[1].heroPose = d.pages[0].heroPose; s.coverFromPage = 0; });
ok(hit(pairWithCover, /אותה נקודה \+ אותה תנוחה ביותר מ-2/),
  "ואותו ספר בדיוק, כשהכריכה נלקחת מעמ' 0, נחסם — זאת ההוכחה שהכריכה נספרת");
// Two pages at the same spot WORD in two different places are two spots.
ok(!hit(plan((d, s) => {
  s.pages[9].spot = s.pages[0].spot;
  d.pages[9].heroPose = d.pages[0].heroPose;
}), /אותה נקודה \+ אותה תנוחה/),
  '"the bed" בחדר השינה ו-"the bed" בכיתה הן שתי נקודות — הקיבוץ הוא לפי מקום+נקודה');
// And the normalisation, which is the half that does the work: a writer that
// answers the same question with a different preposition must not get a second
// spot. Pages 4 and 5 are "the gate"; page 5 becomes "by the gate".
const reworded = plan((d, s) => { s.pages[5].spot = "by the gate"; d.pages[5].heroPose = d.pages[4].heroPose; });
ok(hit(reworded, /אותה נקודה \+ אותה תנוחה ביותר מ-2/),
  '"by the gate" ו-"the gate" הן נקודה אחת, לא שתיים');
ok(sameSpot("by the table", "the table") && sameSpot("at the window sill", "the window sill"),
  "sameSpot מסיר את מילת היחס");
ok(!sameSpot("the table", "the bench"), "sameSpot לא מאחד שתי נקודות שונות");
ok(normaliseSpot("On the Kitchen Tables!") === "kitchen table",
  `נרמול נקודה: "On the Kitchen Tables!" → "${normaliseSpot("On the Kitchen Tables!")}"`);
// A blank pose must not group with every other blank pose, same trap as the
// blank deed above — and a page with no spot at all is law 4's failure, not this
// gate's, so it must be silent here.
ok(!hit(plan((d) => { d.pages[0].heroPose = ""; d.pages[1].heroPose = ""; }), /אותה נקודה \+ אותה תנוחה/),
  "שתי תנוחות ריקות אינן נחשבות לאותה תנוחה");
ok(!hit(plan((d, s) => { s.pages[0].spot = ""; s.pages[1].spot = ""; d.pages[1].heroPose = d.pages[0].heroPose; }),
  /אותה נקודה \+ אותה תנוחה/),
  "ונקודה ריקה אינה מייצרת קבוצה — חסרונה נספר בחוק 4, לא כאן");
console.log("");

console.log(`── 7. רצף מקום (${MAX_CONSECUTIVE_PLACE}) ──`);
const K = "kitchen", G = "garden", S = "street", C = "classroom";
ok(!hit(plan(places(K, K, K, G, G, S, S, C, C, G, G, S)), /באותו מקום/),
  `${MAX_CONSECUTIVE_PLACE} עמודים רצופים באותו מקום עוברים`);
ok(hit(plan(places(K, K, K, K, G, S, S, C, C, G, G, S)), /יותר מ-3 עמודים רצופים באותו מקום.*עמ' 0–3/),
  `${MAX_CONSECUTIVE_PLACE + 1} עמודים רצופים באותו מקום נחסמים`);
// Not a run: four pages in the same place with something between them.
ok(!hit(plan(places(K, K, G, K, K, S, S, C, C, G, G, S)), /באותו מקום/),
  "אותו מקום בארבעה עמודים לא רצופים אינו רצף");
console.log("");

console.log("── 8. הכריכה והעמוד שממנו נלקחה ──");
ok(hit(plan(d => { d.pages[7].staging = COVER_STAGING; }), /העמדת הכריכה ואסורה בעמודי הספר.*עמ' 7/),
  `"${STAGINGS[COVER_STAGING]}" אסורה בעמוד ספר`);
ok(hit(plan((d, s) => { d.pages[4].angle = s.coverAngle; }), /הוא הרגע של הכריכה וקיבל את אותה זווית/),
  "עמוד הכריכה שקיבל את זווית הכריכה נחסם — זה הכפל של כריכה/עמ' 8");
ok(!hit(plan(), /הרגע של הכריכה/), "זווית שונה מהכריכה עוברת");
// The cover angle must actually be compared, not assumed: with no coverAngle on
// the story there is nothing to compare and the gate must not invent a failure.
ok(!hit(plan((d, s) => { s.coverAngle = ""; d.pages[4].angle = A[4]; }), /הרגע של הכריכה/),
  "בלי coverAngle השער שותק במקום לנחש");
// The page must still have somewhere to go. The cover takes one of the sixteen
// and the twelve pages must all differ, so this is the arithmetic that makes the
// rule satisfiable rather than a trap: twelve pages out of fifteen remaining.
ok(A.length - 1 >= 12, `ואחרי שזווית הכריכה נפסלת נשארות ${A.length - 1} זוויות ל-12 עמודים — הכלל בר-קיום`);
console.log("");

console.log("── 9. האור ממליץ ואינו חוסם — ההוראה המפורשת של הבעלים ──");
const allDay = plan(d => { d.pages.forEach(p => { p.light = "bright day"; }); });
ok(allDay.blocking, "ספר שכולו יום אחד עובר (המלצה, לא חסימה)");
ok(allDay.judgement.some(j => /אור/.test(j)), `וההמלצה נרשמה: ${allDay.judgement.filter(j => /אור/.test(j)).join(" | ") || "לא נרשמה"}`);
ok(!plan(d => { d.pages.forEach(p => { p.light = "night"; }); }).failures.some(f => /אור|לילה|מעונן|גשם/.test(f)),
  "ספר שכולו לילה אינו מייצר אף שורת כשל");
const dark = plan();
ok(dark.judgement.some(j => /בהירות/.test(j)),
  `עמוד לילה מסומן לבדיקת בהירות להדפסה: ${dark.judgement.filter(j => /בהירות/.test(j)).join(" | ") || "לא סומן"}`);
ok(!hit(plan(d => { d.pages[2].light = ""; }), /אור/), "אור חסר אינו חוסם");
console.log("");

console.log("── 10. הספירות מדווחות, כדי שהן יהיו נראות ──");
const c = clean.counts;
ok(c && c.deeds && c.objects && c.stagings && c.poses && c.lights,
  `counts נושא את חמשת הצירים: ${c ? Object.keys(c).join(", ") : "חסר"}`);
ok(Array.isArray(c?.darkPages), `darkPages הוא רשימה: [${c?.darkPages}]`);
console.log("");

console.log("── 11. אוצר המילים עצמו ──");
ok(Object.keys(DEEDS).length >= 20, `${Object.keys(DEEDS).length} פעולות — די והותר ל-12 עמודים עם תקרה של 3`);
ok(Object.keys(STAGINGS).length >= 12, `${Object.keys(STAGINGS).length} העמדות`);
ok(Object.keys(POSES).length >= 10, `${Object.keys(POSES).length} תנוחות`);
ok(COVER_STAGING in STAGINGS, "העמדת הכריכה היא ערך חוקי ברשימה הסגורה");
// The fixture's own cover angle has to be one law 4 would pass. Otherwise
// section 8 above is proving the cover gate on a book that would never have
// reached the director in the first place.
ok(COVER_ANGLE in COVER_ANGLES && COVER_ANGLE in ANGLES,
  `זווית הכריכה של ספר הבסיס חוקית בשתי הרשימות: "${COVER_ANGLE}"`);
// A list too small for its own cap would make the cap unsatisfiable and every
// book would fail. 12 pages / cap 3 needs at least 4 actions, and so on.
ok(Object.keys(DEEDS).length >= Math.ceil(12 / MAX_SAME_DEED), "רשימת הפעולות גדולה דיה כדי שהתקרה תהיה בת-קיום");
ok(Object.keys(STAGINGS).length - 1 >= Math.ceil(12 / MAX_SAME_STAGING),
  "רשימת ההעמדות, בלי העמדת הכריכה, גדולה דיה כדי שהתקרה תהיה בת-קיום");
ok(Object.keys(POSES).length >= Math.ceil(12 / MAX_SAME_POSE), "רשימת התנוחות גדולה דיה כדי שהתקרה תהיה בת-קיום");

console.log("");
console.log(fails === 0 ? "✓ כל השערים הוכחו בשני הכיוונים" : `✗ ${fails} בדיקות נכשלו`);
process.exit(fails === 0 ? 0 : 1);
