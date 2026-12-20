// tools/craft-proof.mjs — proof of the craft gate (stage 1 of the fiction fix).
//
// House rule: proofs import the module — a proof that re-types a rule proves a
// copy. And every gate is proved in BOTH directions: the flat book is blocked
// AND the crafted book passes untouched.
//
// The blocked fixture is not invented: it is the full 12-page text of book
// 6435ab72 ("פתחתי את הפיל", age 2), the book whose flatness triggered this
// work. It passed law 3, law 4, the director and every language gate — and it
// is an event list: 48 sentences, zero connectives, the parent's engine
// ("גיבורי על") on 3 pages as decoration. If this gate cannot block THIS book,
// it measures nothing.
//
// Run: node tools/craft-proof.mjs

import {
  craftRules, craftSampleBlock, measureCraft, craftFeedback,
  formatCraftMeasurement, parseCraftEcho, CRAFT_SCHEMA_SNIPPET, CRAFT_SAMPLES,
} from "../craft.js";
import { wordRange, sentenceLimits, splitSentences } from "../law3.js";
import { tokenise } from "../variety.js";

let pass = 0, fail = 0;
const ok = (cond, label, detail = "") => {
  if (cond) { pass++; console.log(`  ✓ ${label}`); }
  else      { fail++; console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`); }
};

const MILAN_IDEA = "מילאן נבו מאוד אוהב גיבורי על וחיות, פילים ארנבים. \nאוהב לשחק וילד מאוד חייכן";
const MILAN_NAME = "מילאן נבו";

// ── the blocked direction: the real flat book ────────────────────────────────
const MILAN_PAGES = [
  "מילאן נבו רץ בשביל ליד הבית. אמא סגרה את הדלת ובאה איתו. מילאן נבו קרא: ״אני גיבור־על!״",
  "ילד בשם רועי עמד ליד הגדר. אמא פתחה את השער. מילאן נבו קרא: ״בוא נשחק!״",
  "רועי הצביע על החצר. ״הכדור שלי התגלגל לבית הקטן.״ אמא נתנה יד למילאן נבו. מילאן נבו עבר בשער.",
  "מילאן נבו עמד על אבן בחצר. על דלת הבית הקטן היה פיל עם עיניים גדולות. אמא דפקה על הדלת. מילאן נבו קפץ אחורה.",
  "אמא הצביעה על החלון. רועי הסתכל פנימה. ״הכדור על הרצפה!״ מילאן נבו דחף את הדלת ליד החלון. הדלת לא זזה.",
  "ארנב בשם נוני קפץ אל המדרגה. נוני שם את האף מתחת לאף של הפיל. אמא זזה הצידה. מילאן נבו התכופף וראה ידית אדומה.",
  "מילאן נבו תפס את הידית האדומה. אמא לקחה את היד של רועי. מילאן נבו משך. הפיל זז עם הדלת. מילאן נבו אמר: ״פתחתי את הפיל!״",
  "בבית הקטן היו כוכבים גדולים מנייר. הם היו על כל התקרה. אמא הרימה את הראש. מילאן נבו הסתכל למעלה. ״כוכב יותר גדול מאמא!״",
  "הכדור היה מתחת לספסל. אמא הרימה כוכב שנפל על הספסל. מילאן נבו הכניס יד מתחת לספסל. הוא תפס את הכדור.",
  "נוני ורועי נכנסו יחד. אמא זזה אל החלון. מילאן נבו שם את הכדור בידיים של רועי. ״עכשיו נשחק יחד.״",
  "בחוץ אמא ישבה על הדשא. רועי גלגל את הכדור. נוני נגע בו עם האף וקפץ אחורה. מילאן נבו צחק. ״גם נוני גיבור־על!״",
  "מילאן נבו חזר עם אמא בשביל. אמא פתחה את דלת הבית. מילאן נבו עשה ביי ביי ביד לרועי ולנוני. ״ביי, גיבורים!״",
];
const milanBook = (craft) => ({ pages: MILAN_PAGES.map((text) => ({ text })), craft });
const milanOpts = { childAge: 2, childName: MILAN_NAME, storyIdea: MILAN_IDEA };

console.log("— כיוון החסימה: הספר השטוח האמיתי —");

// 1. As it actually came back: no craft declaration at all.
{
  const m = measureCraft(milanBook(null), milanOpts);
  console.log(formatCraftMeasurement(m, "מילאן, בלי הצהרה"));
  ok(!m.blocking, "מילאן בלי הצהרת craft — נפסל");
  ok(m.failures.some((f) => f.includes("craft")), "הפסילה נוקבת בהצהרה החסרה");
  ok(m.failures.some((f) => f.includes("שרשרת")), "הפסילה תופסת את רשימת האירועים (0 מילות קישור)");
}

// 2. The strongest attack: a PERFECTLY honest declaration on the same flat
// text. The echo is real — the emotional line is quoted verbatim, the engine
// words are the words the text really uses. The gate must still block, because
// the counts are measured on the TEXT, not on the declaration.
{
  const m = measureCraft(milanBook({
    engine: "גיבורי על",
    engineWords: ["גיבור", "גיבורים"],
    emotionalMomentPage: 6,
    emotionalMomentLine: "פתחתי את הפיל",
    repeatLine: "אמא פתחה את",
  }), milanOpts);
  console.log(formatCraftMeasurement(m, "מילאן, הצהרה כנה"));
  ok(!m.blocking, "מילאן עם הצהרה כנה ומלאה — עדיין נפסל (הטקסט נמדד, לא ההצהרה)");
  ok(m.failures.some((f) => f.includes("המנוע")), "נפסל על המנוע שמקשט (3 עמודים < 4)", m.failures.join(" | "));
  ok(m.failures.some((f) => f.includes("שרשרת")), "נפסל על היעדר שרשרת (0 מקשרים ב-48 משפטים)");
  ok(!m.failures.some((f) => f.includes("רגשי")), "הרגע הרגשי המצוטט קיים בטקסט — לא נפסל עליו (ודאות בלבד)");
  ok(m.notes.some((n) => n.includes("2 עמודים")), "פזמון על 2 עמודים — הערה לעין, לא פסילה (ספק לא חוסם)");
}

// 3. An invisible declaration: the emotional line is NOT on the declared page.
{
  const m = measureCraft(milanBook({
    engine: "גיבורי על", engineWords: ["גיבור"],
    emotionalMomentPage: 3, emotionalMomentLine: "פתחתי את הפיל",
    repeatLine: "אמא פתחה את",
  }), milanOpts);
  ok(m.failures.some((f) => f.includes("לא נמצא בטקסט")), "משפט רגשי שלא בעמוד המוצהר — נפסל (ספירה שמסתפקת בבלתי-נראה אינה מדידה)");
}

// 4. An engine that was not taken from the parent's idea.
{
  const m = measureCraft(milanBook({
    engine: "חלל ואסטרונאוטים", engineWords: ["כדור"],
    emotionalMomentPage: 6, emotionalMomentLine: "פתחתי את הפיל",
    repeatLine: "אמא פתחה את",
  }), milanOpts);
  ok(m.failures.some((f) => f.includes("דברי ההורה")), "מנוע שלא מדברי ההורה — נפסל");
}

// 5. A "refrain" that is just the child's name.
{
  const m = measureCraft(milanBook({
    engine: "גיבורי על", engineWords: ["גיבור"],
    emotionalMomentPage: 6, emotionalMomentLine: "פתחתי את הפיל",
    repeatLine: "מילאן נבו",
  }), milanOpts);
  ok(m.failures.some((f) => f.includes("פזמון") || f.includes("שם הילד")), "פזמון שהוא רק שם הילד — נפסל");
}

// ── the passing direction: a crafted book passes untouched ───────────────────
// Same child, same age, the SAME parent idea — written the way stage 1 demands:
// the superhero love IS the plot (a cape, a rescue), the chain binds the
// sentences, the refrain evolves, one built moment, the budget used.
const GOOD_PAGES = [
  "מילאן מצא בבוקר גלימה אדומה על המיטה. אמא קשרה לו אותה, כי גיבור צריך גלימה. מילאן עמד מול המראה. כמו גיבור אמיתי.",
  "בחצר ישב הארנב של השכנים ליד הגדר. פתאום הארנב קפץ, והגזר שלו נפל לתוך הבור הקטן. מילאן התכופף לראות. הבור היה עמוק.",
  "מילאן הושיט יד אל הבור. היד לא הגיעה, כי הבור היה עמוק מדי. הארנב שם את האף על הרגל של מילאן. ״אני אציל את הגזר,״ אמר מילאן.",
  "אמא הביאה את הכף הגדולה מהמטבח. מילאן חפר ליד הבור. החול זז, אבל הגזר נשאר למטה. מילאן ניסה שוב.",
  "הגלימה של מילאן עפה ברוח. מילאן החזיק את הכף חזק, כמו גיבור אמיתי. הוא לא הפסיק לחפור.",
  "פתאום הכף נגעה במשהו. מילאן שמע קול קטן: טוק. ״הגזר!״ קרא מילאן. הארנב קפץ קפיצה גבוהה.",
  "אבל הגזר נתקע בין שתי אבנים. מילאן משך. הגזר לא זז. אמא אמרה: ״תחשוב, מילאן.״",
  "מילאן הסתכל על האבנים. אחת הייתה קטנה. הוא דחף אותה עם הכף, והאבן זזה הצידה. עכשיו היה מקום.",
  "מילאן משך את הגזר בשתי ידיים. הגזר יצא מהבור עם ענן של חול. מילאן נפל אחורה על הדשא, והגזר בידיים שלו.",
  "הארנב רץ אל הגזר ואכל. מילאן ישב לידו על הדשא. ״הצלתי אותך,״ אמר מילאן לארנב. הגלימה הייתה מלאה חול.",
  "אמא התכופפה אל מילאן. היא ניקתה את החול מהלחי שלו, לאט. ״גיבור שלי,״ אמרה אמא בשקט. מילאן שם את הראש על הכתף שלה.",
  "בערב אמא תלתה את הגלימה ליד המיטה של מילאן. מילאן עצם עיניים, עם חיוך קטן, כמו גיבור אמיתי.",
];
const goodBook = {
  pages: GOOD_PAGES.map((text) => ({ text })),
  craft: {
    engine: "גיבורי על",
    engineWords: ["גיבור", "גלימה", "אציל", "הצלתי"],
    emotionalMomentPage: 10,
    emotionalMomentLine: "גיבור שלי, אמרה אמא בשקט",
    repeatLine: "כמו גיבור אמיתי",
  },
};

console.log("\n— הכיוון השני: ספר שנכתב במלאכה עובר ללא נגיעה —");
{
  const m = measureCraft(goodBook, { childAge: 2, childName: "מילאן", storyIdea: MILAN_IDEA });
  console.log(formatCraftMeasurement(m, "אותו רעיון, כתוב כמנוע"));
  ok(m.blocking, "הספר הטוב עובר — אפס פסילות", m.failures.join(" | "));
  ok(m.details.enginePages?.length >= 4, `המנוע נמדד על ${m.details.enginePages?.length} עמודים (≥4)`);
  ok(m.details.binderSentences >= 4, `${m.details.binderSentences} משפטי קישור (≥4)`);
  ok(m.details.repeatPages?.length >= 3, `הפזמון על ${m.details.repeatPages?.length} עמודים (≥3)`);
  ok(m.notes.length > 0, "מה שהוא שיפוט — נמסר לעין כהערות, לא נחסם");
}

// Age 6: the refrain is optional and its absence does not block.
{
  const m = measureCraft({
    pages: goodBook.pages.map((p) => ({ text: p.text + " " + p.text })), // ~40+ words/page
    craft: { ...goodBook.craft, repeatLine: "" },
  }, { childAge: 6, childName: "מילאן", storyIdea: MILAN_IDEA });
  ok(!m.failures.some((f) => f.includes("repeatLine") || f.includes("חוזר")), "גיל 6 בלי פזמון — לא נפסל על כך");
}

// ── the feedback and the echo ────────────────────────────────────────────────
console.log("\n— המשוב וההד —");
{
  const bad = measureCraft(milanBook(null), milanOpts);
  const fb = craftFeedback(bad);
  ok(fb.length > 0 && bad.failures.every((f) => fb.includes(f)), "המשוב לכתיבה החוזרת נושא כל פסילה במילותיה");
  const good = measureCraft(goodBook, { childAge: 2, childName: "מילאן", storyIdea: MILAN_IDEA });
  ok(craftFeedback(good) === "", "ספר עובר — אין משוב (אין מה לתקן)");
  const echo = parseCraftEcho({ craft: { engine: " x ", engineWords: ["אב", "", 7, "גלימה"], emotionalMomentPage: "3", emotionalMomentLine: 5, repeatLine: null } });
  ok(echo.engineWords.length === 2 && echo.emotionalMomentPage === null && echo.repeatLine === "", "ההד מקשיח טיפוסים ומסנן זבל");
  ok(parseCraftEcho({}) === null, "אין craft — ההד מחזיר null, לא אובייקט ריק");
}

// ── the samples obey the law they illustrate ─────────────────────────────────
// Each per-age sample is counted with law 3's OWN thresholds (imported, not
// re-typed): words inside the band, sentence mean/max inside the limits, and
// at least one binder — a sample that broke the rules would teach the breach.
console.log("\n— דפי הדוגמה עומדים בחוק שהם מדגימים —");
for (const age of [2, 4, 6]) {
  // The sample is measured as exported, never re-extracted from the prompt
  // block by quote-splitting — the samples contain quotes of their own, and a
  // truncated sample measured as whole would be a count of something invisible.
  const sample = age <= 3 ? CRAFT_SAMPLES.young : age <= 5 ? CRAFT_SAMPLES.middle : CRAFT_SAMPLES.older;
  const block = craftSampleBlock(age, "he");
  ok(block.includes(sample), `גיל ${age}: בלוק הדוגמה נושא את הדוגמה במלואה`);
  const [lo, hi] = wordRange(age);
  const { mean, max } = sentenceLimits(age);
  const words = tokenise(sample).length;
  const lens = splitSentences(sample).map((s) => tokenise(s).length).filter((n) => n > 0);
  const sMean = lens.reduce((a, b) => a + b, 0) / lens.length;
  const sMax = Math.max(...lens);
  ok(words >= lo && words <= hi, `גיל ${age}: ${words} מילים בתוך ${lo}–${hi}`);
  ok(sMax <= max && sMean <= mean, `גיל ${age}: משפטים ממוצע ${sMean.toFixed(1)}≤${mean}, מקסימום ${sMax}≤${max}`);
  ok(new Set(lens).size >= 3, `גיל ${age}: ${new Set(lens).size} אורכי משפט שונים — יש מוזיקה`);
  ok(craftSampleBlock(age, "en") === "", `גיל ${age}: ספר אנגלי — אין דוגמה מומצאת`);
}

// ── the rules carry the declaration mandate ──────────────────────────────────
console.log("\n— ההנחיות נושאות את מה שהשער מודד —");
{
  const young = craftRules(2, "מילאן");
  const older = craftRules(6, "מילאן");
  ok(young.includes('"craft"') && young.includes("engineWords"), "הנחיות: הצהרת craft נדרשת במפורש");
  ok(young.includes("משפט חוזר") && young.includes("repeatLine"), "גיל 2: הפזמון נדרש");
  ok(older.includes("רשות"), "גיל 6: הפזמון רשות");
  ok(CRAFT_SCHEMA_SNIPPET.includes('"craft"') && CRAFT_SCHEMA_SNIPPET.includes("emotionalMomentLine"), "קטע הסכימה נושא את כל שדות ההצהרה");
}

console.log(`\n═══ craft-proof: ${pass} עברו, ${fail} נכשלו ═══`);
if (fail) process.exit(1);
