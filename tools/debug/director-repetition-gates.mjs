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
import {
  measureDirection, parseDirection, ANGLES, ACTIONS, STAGINGS, POSES,
  COVER_STAGING, sameObject, normaliseObject,
  MAX_SAME_ACTION, MAX_SAME_OBJECT, MAX_SAME_STAGING, MAX_SAME_POSE,
  MAX_CONSECUTIVE_PLACE,
} from "../../director.js";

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

const story = {
  coverFromPage: 4,
  coverAngle: A[15],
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
  })),
};

const ACT = ["discovering", "running", "showing", "hiding", "startled", "laughing",
             "making", "drawing", "waiting", "searching", "climbing", "giving"];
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
  action: ACT[i],
  mainObject: OBJ[i],
  staging: STG[i],
  heroPose: PSE[i],
  light: i === 7 ? "night" : "bright day",
  scene: `scene ${i}`,
  hands: "empty and relaxed",
  backgroundLife: i < 10 ? "two neighbours carrying a rolled carpet between them" : "",
  backgroundLifeScale: i < 10 ? (i < 8 ? "large" : "small") : "",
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
ok(hit(plan(d => { d.pages[3].action = ""; }), /עמודים בלי פעולה מרכזית.*עמ' 3/),
  "פעולה חסרה נתפסת");
ok(hit(plan(d => { d.pages[3].action = "vibing"; }), /פעולה מרכזית שאינם ברשימה/),
  "פעולה שאינה ברשימה נתפסת");
ok(hit(plan(d => { d.pages[5].staging = ""; }), /עמודים בלי העמדה/), "העמדה חסרה נתפסת");
ok(hit(plan(d => { d.pages[5].heroPose = "floating"; }), /תנוחת הגיבור שאינם ברשימה/),
  "תנוחה שאינה ברשימה נתפסת");
ok(hit(plan(d => { d.pages[2].mainObject = ""; }), /עמודים בלי חפץ מרכזי.*עמ' 2/),
  "חפץ מרכזי חסר נתפס");
// Direction 2: a model answering in a different case must NOT be treated as a
// new value — that is how a cap gets walked around without breaking a rule.
const cased = plan(d => { d.pages.forEach((p, i) => { if (i < 4) p.action = "Opening"; }); });
ok(hit(cased, /פעולה מרכזית חוזר/),
  'ארבעה עמודים עם "Opening" באות גדולה נספרים כאותה פעולה, לא כארבע');
console.log("");

// "opening" is deliberately NOT one of the baseline's twelve actions. Using one
// that is — "drawing" sits on page 7 — made a three-page test secretly a
// four-page test, and the gate was right while the test name was wrong.
console.log(`── 2. תקרת הפעולה (${MAX_SAME_ACTION}) ──`);
ok(!hit(plan(d => { [0, 1, 2].forEach(i => { d.pages[i].action = "opening"; }); }), /פעולה מרכזית חוזר/),
  `${MAX_SAME_ACTION} עמודים עם אותה פעולה עוברים — התקרה היא "יותר מ-", לא "לפחות"`);
ok(hit(plan(d => { [0, 1, 2, 3].forEach(i => { d.pages[i].action = "opening"; }); }), /פעולה מרכזית חוזר ביותר מ-3/),
  `${MAX_SAME_ACTION + 1} עמודים עם אותה פעולה נחסמים`);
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
const farPair = plan(d => {
  d.pages[10].action = d.pages[1].action;
  d.pages[10].heroPose = d.pages[1].heroPose;
  d.pages[10].characters = [...d.pages[1].characters];
});
ok(hit(farPair, /אותה פעולה \+ אותן דמויות \+ אותה תנוחה.*עמ' 1 ו-10/),
  "זוג רחוק (1 ו-10) עם אותה פעולה, אותן דמויות ואותה תנוחה נחסם");
// Direction 2, three ways: one axis different at a time must release the pair.
ok(!hit(plan(d => {
  d.pages[10].heroPose = d.pages[1].heroPose;
  d.pages[10].characters = [...d.pages[1].characters];
}), /אותה פעולה \+ אותן דמויות/), "אותה תנוחה ואותן דמויות אך פעולה אחרת — עובר");
ok(!hit(plan(d => {
  d.pages[10].action = d.pages[1].action;
  d.pages[10].characters = [...d.pages[1].characters];
}), /אותה פעולה \+ אותן דמויות/), "אותה פעולה ואותן דמויות אך תנוחה אחרת — עובר");
ok(!hit(plan(d => {
  d.pages[10].action = d.pages[1].action;
  d.pages[10].heroPose = d.pages[1].heroPose;
}), /אותה פעולה \+ אותן דמויות/), "אותה פעולה ואותה תנוחה אך דמויות אחרות — עובר");
// The set, not the order.
ok(hit(plan(d => {
  d.pages[10].action = d.pages[1].action;
  d.pages[10].heroPose = d.pages[1].heroPose;
  d.pages[10].characters = ["mum", "hero"];
}), /עמ' 1 ו-10/), '["mum","hero"] ו-["hero","mum"] הן אותה קבוצת דמויות');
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
ok(c && c.actions && c.objects && c.stagings && c.poses && c.lights,
  `counts נושא את חמשת הצירים: ${c ? Object.keys(c).join(", ") : "חסר"}`);
ok(Array.isArray(c?.darkPages), `darkPages הוא רשימה: [${c?.darkPages}]`);
console.log("");

console.log("── 11. אוצר המילים עצמו ──");
ok(Object.keys(ACTIONS).length >= 20, `${Object.keys(ACTIONS).length} פעולות — די והותר ל-12 עמודים עם תקרה של 3`);
ok(Object.keys(STAGINGS).length >= 12, `${Object.keys(STAGINGS).length} העמדות`);
ok(Object.keys(POSES).length >= 10, `${Object.keys(POSES).length} תנוחות`);
ok(COVER_STAGING in STAGINGS, "העמדת הכריכה היא ערך חוקי ברשימה הסגורה");
// A list too small for its own cap would make the cap unsatisfiable and every
// book would fail. 12 pages / cap 3 needs at least 4 actions, and so on.
ok(Object.keys(ACTIONS).length >= Math.ceil(12 / MAX_SAME_ACTION), "רשימת הפעולות גדולה דיה כדי שהתקרה תהיה בת-קיום");
ok(Object.keys(STAGINGS).length - 1 >= Math.ceil(12 / MAX_SAME_STAGING),
  "רשימת ההעמדות, בלי העמדת הכריכה, גדולה דיה כדי שהתקרה תהיה בת-קיום");
ok(Object.keys(POSES).length >= Math.ceil(12 / MAX_SAME_POSE), "רשימת התנוחות גדולה דיה כדי שהתקרה תהיה בת-קיום");

console.log("");
console.log(fails === 0 ? "✓ כל השערים הוכחו בשני הכיוונים" : `✗ ${fails} בדיקות נכשלו`);
process.exit(fails === 0 ? 0 : 1);
