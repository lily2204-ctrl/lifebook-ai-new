#!/usr/bin/env node
// ── proof: rule 14, the other direction — the name must not open two
//    consecutive sentences ───────────────────────────────────────────────────
// Owner order 2026-12-23 ("ריכוך כלל 14"): measurable AND blocking, proved in
// BOTH directions — the bad pattern is blocked, the legitimate text passes
// untouched. Imports the module (law3.js), never re-types a rule: a proof that
// re-types a rule proves a copy.
//
// Run:  node tools/name-pronouns-proof.mjs

import {
  measure,
  measureNameOpeners,
  measurePronounClarity,
  law3Rules,
  buildEditorPrompt,
  SAMPLE_PAGE,
} from "../law3.js";
import { CRAFT_SAMPLES } from "../craft.js";

let passed = 0, failed = 0;
const ok = (cond, label) => {
  if (cond) { passed++; console.log(`  ✅ ${label}`); }
  else      { failed++; console.log(`  ❌ ${label}`); }
};

const P = (texts) => texts.map((t) => ({ text: t }));

console.log("━━━ כיוון רע: הדפוס נחסם ━━━");

// 1. The hammer itself — the name opening two consecutive sentences.
{
  const m = measureNameOpeners(P(["נועם רץ אל הדלת. נועם פתח אותה לאט."]), "נועם");
  ok(m.ran && m.hits.length === 1, "שם בפתח שני משפטים רצופים — נתפס (זוג אחד)");
  ok(m.hits[0]?.i === 0 && m.hits[0]?.cur?.startsWith("נועם פתח"), "המציאה מצביעה על העמוד והמשפט הנכונים");
}

// 2. Three in a row — two pairs, both counted.
{
  const m = measureNameOpeners(P(["נועם קם. נועם הלך. נועם חזר."]), "נועם");
  ok(m.hits.length === 2, "שלושה משפטים רצופים בשם — שני זוגות");
}

// 3. Multi-word name typed into the field (the Milan case): the head token is
//    the name, and both forms hammer the same.
{
  const m = measureNameOpeners(P(["מילאן נבו רץ אל הגדר. מילאן קפץ מעליה."]), "מילאן נבו");
  ok(m.ran && m.head === "מילאן" && m.hits.length === 1, "שם מלא בשדה — ראש השם נמדד, הזוג נתפס");
}

// 4. The pair survives sentences with ! and ?.
{
  const m = measureNameOpeners(P(["דנה מצאה את הכדור! דנה זרקה אותו רחוק."]), "דנה");
  ok(m.hits.length === 1, "זוג אחרי סימן קריאה — נתפס");
}

// 5. The full gate blocks: measure() carries the failure and blocking=false.
{
  const good = (t) => t; // page text helper for readability
  const pages = [
    "אמא פתחה את הדלת. נועם נכנס פנימה. הוא חייך אל אמא.",
    "נועם לקח את הדלי. נועם הלך אל הברז.", // the offending page
    ...Array.from({ length: 10 }, (_, k) => good(`בחצר עמד עץ גדול. נועם הביט בו ועלה ענף אחד. "עוד אחד," אמר נועם. (${k})`)),
  ];
  const story = { title: "נועם והעץ", subtitle: "", pages: P(pages), scenePlan: { cast: [{ nameInStory: "אמא" }] } };
  const m = measure(story, "נועם", "בן", 4);
  ok(m.nameOpeners.hits.length === 1 && m.nameOpeners.hits[0].i === 1, "measure() — המציאה על עמוד 1 בלבד");
  ok(m.failures.some((f) => f.includes("השם פותח שני משפטים רצופים")), "measure() — הכשל ברשימת הכשלים");
  ok(m.blocking === false, "measure() — הספר נחסם");
}

console.log("\n━━━ כיוון טוב: טקסט תקין עובר ללא נגיעה ━━━");

// 6. The fixed form — name then pronoun — passes.
{
  const m = measureNameOpeners(P(["נועם רץ אל הדלת. הוא פתח אותה לאט."]), "נועם");
  ok(m.hits.length === 0 && m.tested === 1, "שם ואחריו כינוי — אפס מציאות");
}

// 7. Dialogue immunity: a mother calling the name twice is a vocative,
//    not narration — the quote opener is skipped.
{
  const m = measureNameOpeners(P(['"נועם! נועם!" קראה אמא מהמרפסת. נועם רץ אליה.']), "נועם");
  ok(m.hits.length === 0, "קריאת שם בדיבור במרכאות — לא נספרת, אין זוג");
}

// 8. No prefix stripping: "הגל" is the wave, not the child גל.
{
  const m = measureNameOpeners(P(["הגל עלה על החוף. הגל ירד בחזרה."]), "גל");
  ok(m.hits.length === 0 && m.tested === 0, '"הגל" אינו השם "גל" — אין מציאה');
}

// 9. A prefixed name is a declared MISS (runs the permissive way).
{
  const m = measureNameOpeners(P(["ונועם רץ. ונועם קפץ."]), "נועם");
  ok(m.hits.length === 0, "שם עם תחילית — מוחמץ בכוונה, לא חוסם");
}

// 10. Page boundary is a breath: pairs are counted within a page only.
{
  const m = measureNameOpeners(P(["אמא חייכה. נועם הלך לישון.", "נועם קם בבוקר. הוא התלבש."]), "נועם");
  ok(m.hits.length === 0, "שם בסוף עמוד ובתחילת הבא — לא זוג");
}

// 11. Non-adjacent name openers on the same page pass.
{
  const m = measureNameOpeners(P(["נועם קם מהמיטה. אמא קראה לו מהמטבח. נועם ירד אליה."]), "נועם");
  ok(m.hits.length === 0 && m.tested === 2, "שני משפטים בשם עם משפט ביניהם — תקין");
}

// 12. No name — the check reports "did not run" and blocks nothing.
{
  const m = measureNameOpeners(P(["נועם רץ. נועם קפץ."]), "");
  ok(m.ran === false && m.hits.length === 0, 'בלי שם — "לא רצה", לא "עבר", ולא חוסם');
}

// 13. A clean book still passes measure() end-to-end (blocking stays true
//     with no other findings introduced by this change).
{
  const mkPage = (k) => `בגינה עמד עץ רימון אחד. נועם הביט בו מקרוב וספר שלושה רימונים. "אחד בשבילך," אמר נועם לאמא. (${k})`;
  // Build 12 distinct, in-range pages that pass today's gate except findings
  // unrelated to this proof are avoided by construction being impossible to
  // guarantee — so this assertion is NARROW: only nameOpeners is asserted.
  const story = { title: "נועם והרימון", subtitle: "", pages: P(Array.from({ length: 12 }, (_, k) => mkPage(k))), scenePlan: { cast: [{ nameInStory: "אמא" }] } };
  const m = measure(story, "נועם", "בן", 4);
  ok(m.nameOpeners.hits.length === 0, "ספר בלי הדפוס — אפס מציאות ב-measure()");
  ok(!m.failures.some((f) => f.includes("השם פותח")), "ואין כשל כזה ברשימה");
}

console.log("\n━━━ אי-התנגשות: שני צדי כלל 14 חיים יחד ━━━");

// 14. The HARD side of rule 14 is untouched: a pronoun reaching across another
//     character still blocks.
{
  const pages = P(["אמא פתחה את הסל. הוא שם בפנים את המלפפון."]);
  const pc = measurePronounClarity(pages, "נועם", [{ nameInStory: "אמא" }], "בן");
  ok(pc.ran && pc.hits.length === 1, "הצד הקשיח — כינוי מעבר לדמות אחרת עדיין נתפס");
}

// 15. The corrected pattern satisfies BOTH sides at once:
//     someone else → name; the hero again → pronoun.
{
  const pages = P(["אמא פתחה את הדלת. נועם נכנס פנימה. הוא חייך אליה."]);
  const pc = measurePronounClarity(pages, "נועם", [{ nameInStory: "אמא" }], "בן");
  const no = measureNameOpeners(pages, "נועם");
  ok(pc.hits.length === 0 && no.hits.length === 0, "אחרי דמות אחרת — שם; אחרי הגיבור — כינוי: שני הצדדים עוברים");
}

console.log("\n━━━ הפרומפטים נושאים את הכלל המעודכן ━━━");

// 16. The writer rules carry both directions of rule 14.
{
  const r = law3Rules(4, "בן", "he", "נועם");
  ok(r.includes("השם לא פותח שני משפטים רצופים"), "חוקי הכותב — הכיוון החדש נוכח");
  ok(r.includes("המשפט הבא חוזר לשם הילד/ה"), "חוקי הכותב — הכיוון הקשיח נשאר");
  ok(r.includes("נועם רצה אל הדלת") === false && r.includes("נועם רץ אל הדלת"), "הדוגמה בזכר לילד בן");
  const rf = law3Rules(4, "בת", "he", "נועה");
  ok(rf.includes("נועה רצה אל הדלת") && rf.includes("היא פתחה"), "הדוגמה בנקבה לילדה בת");
}

// 17. The editor prompt: the old prohibition is gone, the conditional
//     permission and the duty to fix the pair are in.
{
  const ep = buildEditorPrompt({ story: { pages: P(["נועם רץ. נועם קפץ."]) }, childName: "נועם", childAge: 4, childGender: "בן", bookLanguage: "he" });
  ok(!ep.includes("אל תחליפי את שם"), "האיסור הגורף על החלפת שם בכינוי — הוסר");
  ok(ep.includes("רק כשאין שום עמימות"), "ההיתר המותנה — נוכח");
  ok(ep.includes("כשהשם פותח שני משפטים רצופים — חובה לתקן"), "חובת התיקון לזוג — נוכחת");
  ok(ep.includes("לפחות הופעה אחת של השם נשארת בו"), "הגבול — השם לא נעלם מעמוד");
  ok(ep.includes("והשם לא פותח שני משפטים רצופים"), "רשימת הבדיקה של העורכת — הסעיף נוסף");
}

// 18. The editor findings block names the page and the fix.
{
  const story = { title: "ספר", subtitle: "", pages: P(["נועם רץ אל הדלת. נועם פתח אותה."]), scenePlan: { cast: [{ nameInStory: "אמא" }] } };
  const m = measure(story, "נועם", "בן", 4);
  const ep = buildEditorPrompt({ story, childName: "נועם", childAge: 4, childGender: "בן", bookLanguage: "he", measurement: m });
  ok(ep.includes("השם פותח שני משפטים רצופים") && ep.includes("פתחי את המשפט השני בכינוי"), "ממצאי הבודק לעורכת — העמוד והתיקון נקובים");
}

// 19. The exemplars the prompts hold up must themselves obey the new rule —
//     a sample that contradicts a blocking rule is a self-defeating prompt.
{
  const l3 = measureNameOpeners(P([SAMPLE_PAGE]), "נועה");
  ok(l3.hits.length === 0, "עמוד הדוגמה של חוק 3 — עומד בכלל החדש");
  const names = { young: "יובל", middle: "דנה", older: "עומר" };
  for (const [k, sample] of Object.entries(CRAFT_SAMPLES)) {
    const m = measureNameOpeners(P([sample]), names[k]);
    ok(m.hits.length === 0, `דוגמת המלאכה (${k}) — עומדת בכלל החדש`);
  }
}

console.log(`\n━━━ סיכום: ${passed} עברו, ${failed} נכשלו ━━━`);
process.exit(failed ? 1 : 0);
