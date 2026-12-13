// The two-direction proof for the central deed added to law4.js on 2026-12-13.
// No model call, no DB, free.
//
//   node tools/debug/law4-deed-gate.mjs
//
// The deed is the owner's item 1: "in the story, the same central action on no
// more than three pages." It is declared by the WRITER and measured here rather
// than in the director — see the DEEDS comment in law4.js for why.
//
// Proved twice, like every gate in this repo. It must FIRE on a book whose hero
// does one thing on four pages, and it must STAY QUIET on a book that uses a
// connecting thread three times. A cap proved in one direction only is either a
// cap that fails every book or a cap that fails none, and from the outside the
// two look identical.
//
// The baseline is asserted clean first. If it ever stops being clean, every
// "fires" test below is passing on the baseline's own failure instead of on the
// thing it claims to test.
import { measureLaw4, parsePagePlan, DEEDS, MAX_SAME_DEED, SITUATIONS, formatPlan } from "../../law4.js";

let fails = 0;
const ok = (c, msg) => { console.log(`  ${c ? "✓" : "✗"} ${msg}`); if (!c) fails++; };

const PLACES = ["kitchen", "garden", "street", "classroom"];
const SIT = Object.keys(SITUATIONS);
const DEED = ["discovering", "running", "showing", "hiding", "startled", "laughing",
              "making", "drawing", "waiting", "searching", "climbing", "giving"];

// A book that breaks nothing in law 4 — four places, no run over three, a
// counted cast of two with one met in the story, four situations, a wow page, a
// humour page, a warmth page, a declared plot, and twelve distinct deeds.
const base = () => ({
  scenePlan: {
    places: PLACES.map(p => ({ id: p, name: p, look: `what ${p} looks like` })),
    cast: [
      { id: "mum", nameInStory: "Mum", look: "a tall woman in a grey cardigan", role: "helps" },
      { id: "ron", nameInStory: "Ron", look: "an older boy in a striped jumper", role: "gets in the way", metInStory: true },
    ],
    plot: { goal: "g", obstacle: "o", twist: "t", ending: "e" },
  },
  pages: Array.from({ length: 12 }, (_, i) => ({
    // Places change every three pages: longest run is 3, the cap exactly.
    place: PLACES[Math.floor(i / 3)],
    sceneChange: `something different on page ${i}`,
    situation: SIT[i % SIT.length],
    deed: DEED[i],
    // Mum on even pages, Ron on odd. Both must be NAMED in the text of the page
    // they are declared on, or the prose check fires.
    characters: i % 2 ? ["ron"] : ["mum"],
    text: i % 2 ? `Ron said something on page ${i}.` : `Mum said something on page ${i}.`,
    wow: i === 2,
    humour: i === 5,
    warmth: i === 9,
    imagePrompt: i === 2 ? "Wide establishing shot, the valley opens below." : "Medium shot, something happens.",
  })),
});

// Mutate, then measure through parsePagePlan — the same door the engine uses, so
// the lower-casing and the trimming are exercised and not bypassed. Returns the
// story alongside the measurement, because formatPlan needs both.
const build = (mutate = () => {}) => {
  const story = base();
  mutate(story);
  story.pages = story.pages.map(p => ({ ...p, ...parsePagePlan(p) }));
  return { story, m: measureLaw4(story, { childAge: 5, childName: "Maya" }) };
};
const measure = (mutate) => build(mutate).m;
const hit = (m, re) => m.failures.some(f => re.test(f));
// A deed used for the cap tests, chosen because it is in DEEDS and is NOT one
// of the baseline's twelve. The same trap was walked into once already in the
// director test: using "drawing" here would collide with the baseline's own
// page 7 and make a three-page test secretly a four-page test — the gate would
// be right and the test name wrong.
const THREAD = "opening";
// The connecting-thread book, reused: three scattered pages of one deed. At the
// cap exactly, so this book PASSES, which is what makes it the right book to
// test the printed report on.
const threadBook = () => build(s => { [0, 4, 8].forEach(i => { s.pages[i].deed = THREAD; }); });

console.log("── 0. הבסיס חייב להיות נקי ──");
const clean = measure();
ok(clean.blocking, `ספר הבסיס עובר${clean.blocking ? "" : ` — ${clean.failures.join(" | ")}`}`);
console.log("");

console.log("── 1. אוצר המילים הסגור ──");
ok(hit(measure(s => { s.pages[3].deed = ""; }), /עמודים עם פעולה מרכזית לא מוכרת.*עמ' 3 \(ריק\)/),
  "פעולה חסרה נתפסת ומדווחת כריקה");
ok(hit(measure(s => { s.pages[3].deed = "vibing"; }), /פעולה מרכזית לא מוכרת.*vibing/),
  "פעולה שאינה ברשימה נתפסת, עם המילה שנכתבה");
console.log("");

console.log(`── 2. התקרה (${MAX_SAME_DEED}) — שני הכיוונים ──`);
// Direction 2: the connecting thread is ALLOWED. This is the case the owner
// named herself — "if the request is 'loves to draw', drawing may be the thread".
const thread = threadBook().m;
ok(!hit(thread, /היא הפעולה המרכזית/),
  `${MAX_SAME_DEED} עמודים עם אותה פעולה עוברים — החוט המקשר מותר, התקרה היא "יותר מ-" ולא "לפחות"`);
ok(thread.blocking, "והספר כולו עובר, לא רק הצ'ק הזה");
// Direction 1: the fourth page is the one that turns a thread into the book.
const four = measure(s => { [0, 4, 8, 11].forEach(i => { s.pages[i].deed = THREAD; }); });
ok(hit(four, new RegExp(`הפעולה "${DEEDS[THREAD]}" \\(${THREAD}\\) היא הפעולה המרכזית ב-4 עמודים`)),
  `${MAX_SAME_DEED + 1} עמודים עם אותה פעולה נחסמים`);
ok(four.failures.some(f => /עמ' 0.*עמ' 4.*עמ' 8.*עמ' 11/.test(f)),
  "והדיווח מונה את ארבעת העמודים בשמם, כדי שהספירה תהיה נראית");
// The real shape of book 58ed6731: one deed on eight of twelve pages.
const eight = measure(s => { [0, 1, 2, 3, 4, 5, 6, 7].forEach(i => { s.pages[i].deed = "drawing"; }); });
ok(hit(eight, /ב-8 עמודים/), "המצב של ספר 58ed6731 — אותה פעולה ב-8 עמודים — נחסם");
console.log("");

console.log("── 3. אות גדולה ואות קטנה הן אותה פעולה ──");
// Pages 0, 4 and 8 get "Drawing"; page 7 of the baseline is already "drawing".
// Folded that is four and the cap fires; unfolded it is 3+1 and NOTHING fires.
// So this assertion passes only if the lower-casing is doing the work.
const cased = measure(s => { [0, 4, 8].forEach(i => { s.pages[i].deed = "Drawing"; }); });
ok(hit(cased, /היא הפעולה המרכזית ב-4 עמודים/),
  '"Drawing" בשלושה עמודים ועוד "drawing" אחד נספרים כארבעה, לא כ-3+1');
ok(!hit(cased, /לא מוכרת/), 'ו-"Drawing" אינה מדווחת כפעולה שאינה ברשימה');
console.log("");

console.log("── 4. הפעולה שורדת את parsePagePlan ──");
// If the field is declared in the prompt and dropped in parsing, the count is
// invisible and measures nothing — the exact failure mode the owner's standing
// rule forbids. This asserts the field survives the door the engine uses.
ok(parsePagePlan({ deed: "  Drawing  " }).deed === "drawing",
  `parsePagePlan משמר ומנרמל: "  Drawing  " → "${parsePagePlan({ deed: "  Drawing  " }).deed}"`);
ok(parsePagePlan({}).deed === "", "שדה חסר הופך למחרוזת ריקה ולא ל-undefined");
console.log("");

console.log("── 5. הספירה נראית בדוח, לא רק בכשל ──");
const c = clean.counts;
ok(c.deeds && Object.keys(c.deeds).length === 12, `counts.deeds נושא את כל ${Object.keys(c.deeds || {}).length} הפעולות`);
ok(c.worstDeed === 1, `counts.worstDeed על ספר עם 12 פעולות שונות: ${c.worstDeed}`);
ok(threadBook().m.counts.worstDeed === MAX_SAME_DEED,
  `ועל ספר עם חוט מקשר הוא מראה את הגודל האמיתי של הקבוצה: ${threadBook().m.counts.worstDeed}`);
// The owner reads the plan, not the counts object. The distribution has to be
// printed on a book that PASSED, or a thread of exactly three — legal, and
// still worth her eye — is invisible. This is the standing rule that an
// invisible count measures nothing, applied to a count that does not block.
const { story: ts, m: tm } = threadBook();
const report = formatPlan(ts, tm);
ok(/פעולות מרכזיות/.test(report), "בלוק הפעולות מודפס בתוכנית");
ok(new RegExp(`${DEEDS[THREAD]}\\s+${MAX_SAME_DEED} עמודים`).test(report),
  `והוא מראה את החוט המקשר בספר שעבר: ${(report.match(new RegExp(`${DEEDS[THREAD]}.*`)) || ["לא נמצא"])[0].trim()}`);
ok(/שער חוק 4: עובר/.test(report) && /פעולות מרכזיות שונות/.test(report),
  "ושורת המעבר מונה כמה פעולות שונות היו");
ok(/עמ' {0,2}0 \|/.test(report), "ועמודת העמודים עצמה עדיין מודפסת");
console.log("");

console.log("── 6. הרשימה בת-קיום ──");
ok(Object.keys(DEEDS).length >= Math.ceil(12 / MAX_SAME_DEED),
  `${Object.keys(DEEDS).length} פעולות מול תקרה של ${MAX_SAME_DEED} — 12 עמודים ניתנים למילוי`);
ok("drawing" in DEEDS, '"drawing" ברשימה בכוונה — החוט המקשר חייב להיות אפשרי כדי להיות מוגבל');
ok(Object.values(DEEDS).every(v => /[\u0590-\u05FF]/.test(v)), "לכל פעולה יש שם עברי לדוח של הבעלים");

console.log("");
console.log(fails === 0 ? "✓ שער הפעולה הוכח בשני הכיוונים" : `✗ ${fails} בדיקות נכשלו`);
process.exit(fails === 0 ? 0 : 1);
