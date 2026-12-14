// The two-direction proof for the exact spot added to law4.js on 2026-12-14.
// No model call, no DB, free.
//
//   node tools/debug/law4-spot-gate.mjs
//
// The spot is the owner's item 1, after she looked at the contact sheet of book
// 0c297fe6: "pages 5, 6, 7 and the cover — the same scene from different angles.
// The reason: 'place' is too general ('the yard'). We need another field — the
// exact point inside the place."
//
// Two caps came out of that, and they are NOT the same cap:
//   · same spot + same pose, at most two pictures — her words, measured in
//     director.js, because the pose is the director's. Proved in
//     tools/debug/director-repetition-gates.mjs section 6b.
//   · same spot alone, at most two pictures — measured HERE. This one is mine,
//     not hers, and the reason it exists is in the MAX_SAME_SPOT comment in
//     law4.js: on 0c297fe6 the three table pages have three different poses, so
//     her literal rule produces a biggest group of exactly two — at the cap,
//     passing — and the four pictures she objected to would have shipped again.
//
// Proved twice, like every gate here. It must FIRE on a book that makes three
// pictures at one table, and it must STAY QUIET on a book that makes two. A cap
// proved in one direction only is either a cap that fails every book or a cap
// that fails none, and from the outside the two look identical.
//
// The baseline is asserted clean first. If it ever stops being clean, every
// "fires" test below is passing on the baseline's own failure instead of on the
// thing it claims to test.
import {
  measureLaw4, parsePagePlan, formatPlan, spotGroups,
  normaliseSpot, sameSpot, MAX_SAME_SPOT,
} from "../../law4.js";
// The clean book and its ingredients. Shared with the other law-4 gate tests —
// see the header of _fixture-law4-book.mjs for why there is only one copy.
import { SPOT, COVER_FROM, buildBook } from "./_fixture-law4-book.mjs";

let fails = 0;
const ok = (c, msg) => { console.log(`  ${c ? "✓" : "✗"} ${msg}`); if (!c) fails++; };

const build = (mutate) => {
  const story = buildBook(mutate);
  return { story, m: measureLaw4(story, { childAge: 5, childName: "Maya" }) };
};
const measure = (mutate) => build(mutate).m;
const hit = (m, re) => m.failures.some(f => re.test(f));
// The courtyard table of 0c297fe6, rebuilt: three consecutive pages at one spot
// inside one place. The baseline's pages 3, 4 and 5 are all in the garden, so
// giving them one spot reproduces the real book without also tripping the
// place-run cap.
const TABLE = "the courtyard table";
const threePages = s => { [3, 4, 5].forEach(i => { s.pages[i].spot = TABLE; }); };

console.log("── 0. הבסיס חייב להיות נקי ──");
const clean = measure();
ok(clean.blocking, `ספר הבסיס עובר${clean.blocking ? "" : ` — ${clean.failures.join(" | ")}`}`);
// Not decoration. The fixture deliberately holds two groups AT the cap — pages 3
// and 4 share "the gate", and page 2 is alone at "the table" while the cover is
// taken from page 2 — so the baseline being clean is itself the proof that the
// cap is "more than two" and not "two or more". That is the half of a cap that
// is usually wrong.
ok(clean.counts.worstSpot === MAX_SAME_SPOT,
  `והקבוצה הגדולה בו עומדת בדיוק על התקרה (${clean.counts.worstSpot}) ועוברת — כך נמדד ש"יותר מ-" ולא "לפחות"`);
console.log("");

console.log("── 1. השדה קיים בכלל ──");
ok(hit(measure(s => { s.pages[3].spot = ""; }), /עמודים בלי נקודה מדויקת בתוך המקום.*עמ' 3/),
  "נקודה חסרה נתפסת ומדווחת בשם העמוד");
ok(hit(measure(s => { delete s.pages[3].spot; }), /עמודים בלי נקודה מדויקת/),
  "ושדה שלא נכתב כלל נתפס גם הוא");
// A missing spot must not ALSO be counted as a spot shared with the other
// missing spots — three blank pages are three faults, not a group of three.
const blanks = measure(s => { [3, 4, 5].forEach(i => { s.pages[i].spot = ""; }); });
ok(!hit(blanks, /אותה נקודה ביותר/),
  "ושלוש נקודות ריקות אינן מדווחות כשלוש תמונות באותה נקודה — חסרון הוא חסרון, לא קבוצה");
console.log("");

console.log(`── 2. התקרה (${MAX_SAME_SPOT}) — שני הכיוונים ──`);
// Direction 2: two pictures at one spot are ALLOWED. The hero is permitted to
// come back to the table once.
const two = measure(s => { [3, 4].forEach(i => { s.pages[i].spot = TABLE; }); });
ok(!hit(two, /אותה נקודה ביותר/),
  `${MAX_SAME_SPOT} תמונות באותה נקודה עוברות — חזרה אחת לשולחן מותרת`);
ok(two.blocking, "והספר כולו עובר, לא רק הצ'ק הזה");
// Direction 1: the third picture is the one she objected to.
const three = build(threePages);
ok(hit(three.m, new RegExp(`אותה נקודה ביותר מ-${MAX_SAME_SPOT} תמונות \\(הכריכה נספרת\\)`)),
  `${MAX_SAME_SPOT + 1} תמונות באותה נקודה נחסמות`);
ok(three.m.failures.some(f => /עמ' 3, עמ' 4, עמ' 5/.test(f)),
  "והדיווח מונה את שלושת העמודים בשמם, כדי שהספירה תהיה נראית");
ok(three.m.failures.some(f => f.includes(TABLE) && f.includes("garden")),
  "ואומר באיזו נקודה ובאיזה מקום");
// The real shape of 0c297fe6: three pages at the table AND a cover taken from
// one of them — four pictures of one table.
const four = build(s => { threePages(s); s.coverFromPage = 4; });
ok(hit(four.m, /4 תמונות/),
  "המצב של ספר 0c297fe6 — שלושה עמודים ליד השולחן והכריכה מאחד מהם — מדווח כארבע תמונות");
ok(four.m.failures.some(f => /הכריכה/.test(f)),
  "והכריכה מופיעה ברשימה בשמה, לא רק במספר");
console.log("");

console.log("── 3. הכריכה נספרת — ההוראה המפורשת ──");
// The cover is the thirteenth picture. Two pages at a spot is legal; two pages
// plus a cover standing at the same spot is three. This is the assertion that
// says so, and it is the only place in the law-4 suite where the cover's own
// contribution to a count is what decides.
const pairNoCover = measure(s => {
  [6, 7].forEach(i => { s.pages[i].spot = TABLE; });
});
ok(!hit(pairNoCover, /אותה נקודה ביותר/),
  "עמ' 6 ו-7 באותה נקודה, והכריכה במקום אחר — עובר");
const pairWithCover = measure(s => {
  [6, 7].forEach(i => { s.pages[i].spot = TABLE; });
  s.coverFromPage = 6;
});
ok(hit(pairWithCover, /אותה נקודה ביותר/),
  "ואותו ספר בדיוק, כשהכריכה נלקחת מעמ' 6 — נחסם. זאת ההוכחה שהכריכה נספרת");
// And it is live in the baseline too, not only in a mutation: page 2 is the only
// page at its spot, and the cover is taken from page 2, so that group is a pair.
const coverGroup = spotGroups(buildBook()).find(g => g.cover);
ok(coverGroup && coverGroup.size === 2 && coverGroup.pages.join() === String(COVER_FROM),
  `ובספר הבסיס הכריכה כבר תורמת לקבוצה: עמ' ${COVER_FROM} לבדו ב-"${SPOT[COVER_FROM]}" ועוד הכריכה = ${coverGroup?.size}`);
console.log("");

console.log("── 4. אותה נקודה בשלושה מקומות שונים היא שלוש נקודות ──");
// A spot is a point in a place, so grouping is by (place, spot). If it were by
// the words alone, one lamp standing in three different rooms would read as
// three pictures of one lamp and block a book that repeats nothing.
//
// "the lamp" and not "the door": the kitchen already holds "the back door step",
// and {door} is a word-subset of {back, door, step}, so a door in the kitchen
// joins the cover's group and this test would fail on a collision it never meant
// to create. That is the containment rule working — see the SPOT comment in the
// fixture, which now records it.
const threePlaces = measure(s => {
  s.pages[0].spot = "the lamp";   // kitchen
  s.pages[3].spot = "the lamp";   // garden
  s.pages[6].spot = "the lamp";   // street
});
ok(!hit(threePlaces, /אותה נקודה ביותר/),
  '"the lamp" בשלושה מקומות שונים הוא שלוש נקודות — הקיבוץ הוא לפי מקום+נקודה');
// The other direction of the same rule, so it is not a gate that never fires:
// the same lamp in ONE place, three times, is three pictures of a lamp.
ok(hit(measure(s => { [3, 4, 5].forEach(i => { s.pages[i].spot = "the lamp"; }); }), /3 תמונות/),
  "ואותה נקודה שלוש פעמים באותו מקום — נחסמת");
console.log("");

console.log("── 5. איות אחר אינו נקודה אחרת — כך עוקפים תקרה ──");
// The notebook case, applied to spots: "the table" / "the tables" / "On the
// Table!" / "by the table" are four strings and one table. Without folding, a
// cap of two is walked around by typing.
const spellings = measure(s => {
  s.pages[3].spot = "the table";
  s.pages[4].spot = "the tables";
  s.pages[5].spot = "On the Table!";
});
ok(hit(spellings, /3 תמונות/),
  '"the table" / "the tables" / "On the Table!" נספרות כשלוש תמונות באותה נקודה, לא כאחת־אחת־אחת');
ok(spellings.failures.some(f => /\//.test(f)),
  "והדיווח מראה את כל האיותים שנמצאו, כדי שיהיה אפשר לראות למה הם אוחדו");
// The preposition is the spot's own extra step. An object does not need it; a
// spot does, because "by the gate" and "the gate" are the same gate.
const prepositions = measure(s => {
  s.pages[3].spot = "the gate";
  s.pages[4].spot = "by the gate";
  s.pages[5].spot = "next to the gate";
});
ok(hit(prepositions, /3 תמונות/),
  '"the gate" / "by the gate" / "next to the gate" הן נקודה אחת');
ok(sameSpot("in front of the big gate", "the gate"),
  "sameSpot מסיר את מילת היחס ומכיל מילים, לא תת-מחרוזות");
ok(!sameSpot("the gate", "the window"), "ואינו מאחד שתי נקודות שונות");
ok(normaliseSpot("  At the Kitchen Tables!  ") === "kitchen table",
  `נרמול: "  At the Kitchen Tables!  " → "${normaliseSpot("  At the Kitchen Tables!  ")}"`);
console.log("");

console.log("── 6. הנקודה שורדת את parsePagePlan ──");
// If the field is declared in the prompt and dropped in parsing, the count is
// invisible and measures nothing — the standing rule. This asserts the field
// survives the door the engine actually uses.
ok(parsePagePlan({ spot: "  The Table  " }).spot === "the table",
  `parsePagePlan משמר ומנרמל: "  The Table  " → "${parsePagePlan({ spot: "  The Table  " }).spot}"`);
ok(parsePagePlan({}).spot === "", "שדה חסר הופך למחרוזת ריקה ולא ל-undefined");
// The words themselves are kept — the folding happens in sameSpot, not in the
// parser. A parser that stored "kitchen table" would lose the owner's own words
// from the report she reads.
ok(parsePagePlan({ spot: "by the kitchen tables" }).spot === "by the kitchen tables",
  "והוא אינו מקפל: המילים נשמרות כפי שנכתבו, הקיפול קורה בהשוואה");
console.log("");

console.log("── 7. הספירה נראית בדוח, לא רק בכשל ──");
const c = clean.counts;
ok(c.spots === spotGroups(buildBook()).length && c.spots === 11,
  `counts.spots על ספר הבסיס: ${c.spots} נקודות שונות ל-13 תמונות`);
ok(c.worstSpot === 2, `counts.worstSpot מראה את הגודל האמיתי של הקבוצה הגדולה: ${c.worstSpot}`);
// The owner reads the plan, not the counts object. The spread has to be printed
// on a book that PASSED, or a pair at exactly the cap — legal, and still worth
// her eye — is invisible. Invisible counts measure nothing.
const { story: ps, m: pm } = build();
const report = formatPlan(ps, pm);
ok(/נקודות מדויקות/.test(report), "בלוק הנקודות מודפס בתוכנית");
ok(/"the gate" ב-"garden" — 2 תמונות/.test(report),
  `והוא מראה את הזוג החוקי: ${(report.match(/.*the gate.*/) || ["לא נמצא"])[0].trim()}`);
ok(/הכריכה/.test(report.match(/"the back door step".*/)?.[0] || ""),
  `ומראה את הכריכה בתוך הקבוצה שלה: ${(report.match(/"the back door step".*/) || ["לא נמצא"])[0].trim()}`);
ok(/נקודה: the window sill/.test(report), "ולכל עמוד יש שורת נקודה משלו");
ok(/נקודות מדויקות \(הגדולה: 2 תמונות\)/.test(report),
  "ושורת המעבר מונה את הנקודות ואת הגדולה שבהן");
// And on a book that failed, the over-cap group is marked where she reads it.
const overReport = formatPlan(three.story, three.m);
ok(/← מעל התקרה/.test(overReport), "ובספר שנכשל הקבוצה שמעל התקרה מסומנת בשורה שלה");
console.log("");

console.log("── 8. הכלל בר-קיום ──");
// A cap of 2 over 13 pictures needs at least 7 spots. The prompt asks for them
// per page, so this is a statement about arithmetic, not about the model: a cap
// that cannot be satisfied is a cap that fails every book.
ok(Math.ceil(13 / MAX_SAME_SPOT) <= 12,
  `תקרה של ${MAX_SAME_SPOT} דורשת לפחות ${Math.ceil(13 / MAX_SAME_SPOT)} נקודות ל-13 תמונות — אפשרי ב-12 עמודים`);
const g = spotGroups(buildBook());
ok(g.every(x => x.size >= 1) && g.reduce((a, x) => a + x.size, 0) === 13,
  `והקיבוץ מונה בדיוק 13 תמונות: ${g.reduce((a, x) => a + x.size, 0)}`);

console.log("");
console.log(fails === 0 ? "✓ שער הנקודה המדויקת הוכח בשני הכיוונים" : `✗ ${fails} בדיקות נכשלו`);
process.exit(fails === 0 ? 0 : 1);
