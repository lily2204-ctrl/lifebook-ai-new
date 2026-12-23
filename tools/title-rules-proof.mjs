#!/usr/bin/env node
// ── proof: stage 3 — the titles ──────────────────────────────────────────────
// Owner order 2026-12-23 ("שלב 3 — הכותרות"): (1) the formulas deleted from the
// draw ("{שם} ו{חפץ}", "{שם} ו{דמות}") are banned on the OUTPUT — a blocking
// check on the title AND the subtitle; (2) the subtitle gets rules of its own;
// (3) the quote angle must stand alone on a cover — the judgement half goes to
// the writer as guidance, the measurable half (the quote is really said in the
// story) gates; (4) rule 11's contradictory example ("איתן והשועל הזהוב") is
// fixed. Proved in BOTH directions. Imports the modules, never re-types a rule.
//
// Run:  node tools/title-rules-proof.mjs

import {
  measure,
  measureTitle,
  measureQuoteTitle,
  law3Rules,
  buildEditorPrompt,
} from "../law3.js";
import { TITLE_ANGLES, varietyRules } from "../variety.js";

let passed = 0, failed = 0;
const ok = (cond, label) => {
  if (cond) { passed++; console.log(`  ✅ ${label}`); }
  else      { failed++; console.log(`  ❌ ${label}`); }
};
const has = (reasons, frag) => reasons.some(r => r.includes(frag));
const P = (texts) => texts.map((t) => ({ text: t }));
const goodPages = (name) => Array.from({ length: 12 }, (_, k) =>
  `בגינה עמד עץ רימון אחד. ${name} הביט בו מקרוב וספר שלושה רימונים. "עוד אחד בשבילך," אמר ${name} לאמא. (${k})`);

console.log("━━━ כיוון רע: הנוסחה שנמחקה מההגרלה נחסמת על הפלט ━━━");

// 1. The formula on the title — the exact shelf shape.
{
  const m = measureTitle("נועם והכדור", "ערב אחד בגינה", 4, "נועם");
  ok(!m.pass && has(m.reasons, 'הנוסחה "{שם} ו...') && has(m.reasons, "כותרת:"), 'כותרת "נועם והכדור" — הנוסחה נתפסת');
}

// 2. The formula on the SUBTITLE — the order names both lines explicitly.
{
  const m = measureTitle("מי מטפס הכי גבוה", "נועם והחתול", 4, "נועם");
  ok(!m.pass && has(m.reasons, "כותרת משנה: הנוסחה"), "הנוסחה בכותרת המשנה — נתפסת גם שם");
}

// 3. The old rule-11 example itself is now blocked — the contradiction is dead.
{
  const m = measureTitle("איתן והשועל הזהוב", "", 5, "איתן");
  ok(!m.pass && has(m.reasons, "הנוסחה"), '"איתן והשועל הזהוב" — הדוגמה הישנה של סעיף 11 נפסלת בעצמה');
}

// 4. Multi-word name in the field (the Milan case) — the head token hammers.
{
  const m = measureTitle("מילאן והגדר", "", 4, "מילאן נבו");
  ok(!m.pass && has(m.reasons, "הנוסחה"), "שם מלא בשדה — ראש השם נמדד והנוסחה נתפסת");
}

// 4b. The FULL multi-word name before the ו — the hole calibration found: the
//     subtitle "מילאן נבו והכדור" of real book 6435ab72 escaped the head-only
//     check because "נבו" sat where the ו-word was expected.
{
  const m = measureTitle("פתחתי את הפיל", "מילאן נבו והכדור", 4, "מילאן נבו");
  ok(!m.pass && has(m.reasons, "כותרת משנה: הנוסחה"), 'השם המלא לפני ה-ו ("מילאן נבו והכדור") — נתפס (החור מהכיול)');
}

// 5. The same formula in English — "and" as the second word.
{
  const m = measureTitle("Noa and the Kite", "", 4, "Noa");
  ok(!m.pass && has(m.reasons, "הנוסחה"), "הנוסחה באנגלית (and) — נתפסת");
}

// 6. Subtitle identical to the title (punctuation cannot hide it).
{
  const m = measureTitle("נועם מטפס", "נועם מטפס!", 4, "נועם");
  ok(!m.pass && has(m.reasons, "זהה לכותרת"), "כותרת משנה זהה לכותרת — נתפסת גם עם סימן קריאה");
}

// 7. The name opening BOTH cover lines.
{
  const m = measureTitle("נועם מטפס", "נועם והערב הגדול", 4, "נועם");
  ok(!m.pass && has(m.reasons, "השם פותח גם את הכותרת וגם"), "שם בפתח שתי השורות — נתפס");
}

// 8. measure() end-to-end: the formula blocks the book.
{
  const story = { title: "נועם והכדור", subtitle: "", pages: P(goodPages("נועם")), scenePlan: { cast: [{ nameInStory: "אמא" }] } };
  const m = measure(story, "נועם", "בן", 4);
  ok(m.failures.some(f => f.includes("הנוסחה")) && m.blocking === false, "measure() — הנוסחה ברשימת הכשלים והספר נחסם");
}

// 9. Quote angle, measurable half: the title is NOT said in the story → blocks.
{
  const story = {
    title: "פתחתי את הפיל", subtitle: "",
    pages: P(goodPages("נועם")),
    scenePlan: { cast: [{ nameInStory: "אמא" }] },
    varietyDraw: { titleAngle: "quote", echo: { dropped: [] } },
  };
  const m = measure(story, "נועם", "בן", 4);
  ok(m.quoteTitle.ran === true && m.quoteTitle.found === false, "זווית ציטוט — כותרת שלא נאמרת בסיפור: ran=true, found=false");
  ok(m.failures.some(f => f.includes("אינה מופיעה בטקסט הסיפור")) && m.blocking === false, "measure() — כשל הציטוט חוסם");
  const ep = buildEditorPrompt({ story, childName: "נועם", childAge: 4, childGender: "בן", bookLanguage: "he", measurement: m });
  ok(ep.includes("אינה נאמרת בסיפור") && ep.includes("מובנת לבדה על כריכה"), "ממצאי הבודק לעורכת — התיקון לציטוט נקוב");
}

console.log("\n━━━ כיוון טוב: כותרות לגיטימיות עוברות ללא נגיעה ━━━");

// 10. A plain good pair passes.
{
  const m = measureTitle("נועם מטפס", "ערב אחד בגינה", 4, "נועם");
  ok(m.pass && m.nameChecked, "כותרת טובה + כותרת משנה טובה — עוברות");
}

// 11. The OTHER deleted patterns were not banned — possessive still passes.
{
  const m = measureTitle("הכדור של נועם", "", 4, "נועם");
  ok(m.pass, '"הכדור של נועם" — דפוס שלא נאסר, עובר (החסימה צרה)');
}

// 12. ו' not after the NAME is not the formula: "אמא ונועם" opens with אמא.
{
  const m = measureTitle("אמא ונועם בדרך", "", 4, "נועם");
  ok(m.pass, '"אמא ונועם בדרך" — השם אינו הפותח, לא הנוסחה');
}

// 12b. A multi-word name followed by a plain word is NOT the formula.
{
  const m = measureTitle("מילאן נבו מציל ארנב", "", 4, "מילאן נבו");
  ok(m.pass, '"מילאן נבו מציל ארנב" — שם מלא ואחריו פועל, לא הנוסחה');
}

// 13. Name + verb (a drawn angle) passes — the ban is on ו' החיבור only.
{
  const m = measureTitle("נועם ניצח", "הלילה שבו הכל השתנה", 6, "נועם");
  ok(m.pass, '"נועם ניצח" — שם + פועל עובר');
}

// 14. Subtitle that CONTAINS the title but adds to it — not identity, passes.
{
  const m = measureTitle("עוד אחד", "עוד אחד ועוד אחד למעלה", 4, "נועם");
  ok(m.pass, "כותרת משנה שמכילה את הכותרת ומוסיפה — עוברת (רק זהות נפסלת)");
}

// 15. Name opens the title only; the subtitle opens elsewhere — passes.
{
  const m = measureTitle("נועם מטפס", "הערב שבו הגדר נהייתה הר", 6, "נועם");
  ok(m.pass, "השם בפתח הכותרת בלבד — עובר");
}

// 16. No name — the name checks declare they did not run, and nothing blocks.
{
  const m = measureTitle("נועם והכדור", "", 4, "");
  ok(m.pass && m.nameChecked === false, 'בלי שם — nameChecked=false, הנוסחה לא נבדקת ולא חוסמת');
}

// 17. Quote angle, the quote IS said in the story — found, passes, even when
//     the page wraps it in quote marks and punctuation.
{
  const pages = P(goodPages("נועה"));
  const story = {
    title: "עוד אחד בשבילך", subtitle: "",
    pages, scenePlan: { cast: [{ nameInStory: "אמא" }] },
    varietyDraw: { titleAngle: "quote", echo: { dropped: [] } },
  };
  const q = measureQuoteTitle(story);
  ok(q.ran === true && q.found === true, "זווית ציטוט — הציטוט באמת נאמר: עובר, גם דרך מרכאות ופיסוק");
}

// 18. Not the quote angle — the check does not run and never blocks.
{
  const story = { title: "כותרת שאיננה בטקסט", pages: P(["שורה אחת."]), varietyDraw: { titleAngle: "twist", echo: { dropped: [] } } };
  const q = measureQuoteTitle(story);
  ok(q.ran === false && q.found === null, "זווית שאינה ציטוט — לא רצה, לא חוסם");
}

// 19. The writer declared the quote angle dropped — the check stands down.
{
  const story = { title: "כותרת", pages: P(["שורה אחת."]), varietyDraw: { titleAngle: "quote", echo: { dropped: ["quote"] } } };
  const q = measureQuoteTitle(story);
  ok(q.ran === false, "זווית ציטוט שהכותב ויתר עליה — לא רצה");
}

// 20. A template book (no draw at all) — the check stands down.
{
  const q = measureQuoteTitle({ title: "כותרת", pages: P(["שורה אחת."]) });
  ok(q.ran === false, "ספר תבנית בלי הגרלה — לא רצה");
}

console.log("\n━━━ הפרומפטים נושאים את הכללים — והסתירה בסעיף 11 מתה ━━━");

// 21. Rule 11: the banned formula is named, the old positive example is gone.
{
  const r = law3Rules(4, "בן", "he", "נועם");
  ok(!r.includes('ברוח של "איתן והשועל הזהוב"'), 'הדוגמה החיובית הסותרת ("ברוח של...") — הוסרה');
  ok(r.includes("נוסחת המדף אסורה") && r.includes('"איתן והשועל הזהוב"'), "הנוסחה האסורה נקובה — והדוגמה הישנה מוצגת כפסולה");
  ok(r.includes("נשימה שנייה, לא כותרת שנייה"), "כללי כותרת המשנה — נוכחים");
  ok(r.includes("פתחתי את הפיל"), "הדוגמה האסורה לציטוט — נוכחת כהנחיה");
}

// 22. The editor prompt carries the same rules.
{
  const ep = buildEditorPrompt({ story: { pages: P(["שורה אחת."]) }, childName: "נועם", childAge: 4, childGender: "בן", bookLanguage: "he" });
  ok(ep.includes("נוסחת המדף אסורה בשתי השורות"), "פרומפט העורכת — איסור הנוסחה בשתי השורות");
  ok(ep.includes("מוסיפה משהו שהכותרת לא אמרה"), "פרומפט העורכת — תפקיד כותרת המשנה");
  ok(ep.includes("מובנת לבדה על כריכה"), "פרומפט העורכת — דרישת הציטוט העומד לבדו");
}

// 23. The quote angle's own text (the writer's guidance) carries the standalone
//     requirement and the forbidden example.
{
  const quote = TITLE_ANGLES.find(a => a.id === "quote");
  ok(quote && quote.en.includes("never read the story") && quote.en.includes("I opened the elephant"),
     "זווית הציטוט — הדרישה והדוגמה האסורה בטקסט הזווית עצמו");
  const rules = varietyRules({ openingPlace: null, obstacle: "lost", twist: "helper", titleAngle: "quote", metName: null }, { childAge: 4 });
  ok(rules.includes("never read the story"), "ההנחיה זורמת לפרומפט הכותב דרך varietyRules");
}

// 24. A fully clean book end-to-end: nothing new blocks it.
{
  const story = {
    title: "מי מטפס הכי גבוה", subtitle: "ערב אחד בגינה",
    pages: P(goodPages("נועם")), scenePlan: { cast: [{ nameInStory: "אמא" }] },
    varietyDraw: { titleAngle: "question", echo: { dropped: [] } },
  };
  const m = measure(story, "נועם", "בן", 4);
  ok(m.title.pass && m.quoteTitle.ran === false, "ספר נקי — בדיקות הכותרת עוברות, בדיקת הציטוט לא רצה");
  ok(!m.failures.some(f => f.includes("נוסחה") || f.includes("ציטוט")), "ואין כשל כותרות ברשימה");
}

console.log(`\n━━━ סיכום: ${passed} עברו, ${failed} נכשלו ━━━`);
process.exit(failed ? 1 : 0);
