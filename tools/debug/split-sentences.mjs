// The sentence-splitter fix, proved in BOTH directions, then swept across every
// stored book. No model call, no money.
//
// 1. the unit proof: a period inside the closing quote now ends a sentence,
//    and a REAL long sentence is still caught.
// 2. the sweep: how many "long sentence" findings across the saved books were
//    this bug and not a long sentence.
import { createClient } from "@supabase/supabase-js";
import { splitSentences, measureAgeLanguage, sentenceLimits } from "../../law3.js";

// The splitter exactly as it was before the fix, so "before" is the real before
// and not a retyped approximation of it.
const splitOld = text => String(text || "")
  .split(/(?<=[.!?…])\s+|\n+/)
  .map(s => s.replace(/^[״"'“„\s]+|[״"'”\s]+$/g, "").trim())
  .filter(s => s.length > 1);

const words = s => s.split(/\s+/).filter(Boolean).length;
let bad = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? "✓" : "✗ BUG"}  ${name}`);
  if (!ok) { console.log(`     קיבלנו: ${JSON.stringify(got)}`); console.log(`     ציפינו: ${JSON.stringify(want)}`); }
};

console.log("── 1. כיוון א: הנקודה בתוך המרכאות חייבת לסיים משפט ──");

// The exact two lines the editor experiment produced (2026-12-10).
const b2 = `היא אמרה לסופיה: "אני אצייר לך אותו עד שהאוטובוס יבוא." אמא שמה את התפוחים בשקית.`;
const a9 = `"הוא קטן כדי שתוכלי לקחת אותו איתך." סופיה החזיקה את הדף קרוב לחזה ועלתה לאוטובוס.`;
for (const [label, text] of [["זרוע B עמ' 2", b2], ["זרוע A עמ' 9", a9]]) {
  const before = splitOld(text), after = splitSentences(text);
  console.log(`${label}`);
  console.log(`  לפני התיקון: ${before.length} משפט (${before.map(words).join(", ")} מילים)`);
  console.log(`  אחרי התיקון: ${after.length} משפטים (${after.map(words).join(", ")} מילים)`);
  check(`  ${label} נספר כשניים, ואף אחד מהם לא ארוך מ-14`, after.length === 2 && after.every(s => words(s) <= 14), true);
}
check(`מרכאות עם סימן קריאה: "די!" ואז משפט חדש`, splitSentences(`היא צעקה "די!" הכלב עצר.`).length, 2);
check(`מרכאות עם סימן שאלה: "למה?" ואז משפט חדש`, splitSentences(`"למה?" אמא הסתכלה עליה.`).length, 2);

console.log("\n── 2. כיוון ב: משפט ארוך אמיתי חייב עוד להיתפס ──");
const real = "מאיה הלכה עם אמא שלה לשוק הגדול שבקצה הרחוב וקנתה שם תפוחים אדומים ובננות וגם לחם טרי מהמאפייה שבפינה.";
const realSplit = splitSentences(real);
console.log(`  ${realSplit.length} משפט, ${words(realSplit[0])} מילים`);
check("  משפט אמיתי של 20 מילים עוד נתפס כמשפט אחד ארוך", realSplit.length === 1 && words(realSplit[0]) > 14, true);
const al = measureAgeLanguage([{ text: real }], 5);
check("  measureAgeLanguage עוד מדווח עליו ב-tooLong", al.tooLong.length, 1);

// And a long sentence that ENDS in a quote must not be let through by the fix.
const realQuoted = `מאיה אמרה: "אני אצייר לך לווייתן גדול וכחול עם נקודות על הגב ועם זנב ארוך שמגיע עד החלון."`;
check("  משפט ארוך שכולו בתוך מרכאות עוד נתפס", measureAgeLanguage([{ text: realQuoted }], 5).tooLong.length, 1);

console.log("\n── 3. רגרסיה: מה שהיה נכון חייב להישאר נכון ──");
const same = [
  [`"אתה לא חייב להיות גדול," מאיה אמרה ללווייתן שלה.`, 1, "פסיק בתוך המרכאות — ייחוס, משפט אחד"],
  [`מאיה ציירה תפוח. אמא הרימה תפוח מהדוכן.`, 2, "שתי נקודות רגילות"],
  [`הוא שם, אחרי הפינה.`, 1, "משפט אחד עם פסיק"],
  [``, 0, "טקסט ריק"],
];
for (const [text, want, why] of same) {
  const before = splitOld(text).length, after = splitSentences(text).length;
  check(`  ${why} — ${after} משפטים, וללא שינוי מלפני התיקון`, [after, after === before], [want, true]);
}

console.log("\n── 4. הסריקה: כל הספרים השמורים ──");
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data: rows, error } = await sb.from("books")
  .select("book_id, child_age, child_name, language, generated_book, created_at")
  .order("created_at", { ascending: false });
if (error) { console.error(`DB: ${error.message}`); process.exit(1); }

const books = (rows || []).filter(r => (r.generated_book?.pages?.length || 0) > 0);
let booksAffected = 0, findingsBefore = 0, findingsAfter = 0, flipped = 0;
const detail = [];

for (const r of books) {
  const age   = r.child_age;
  const lim   = sentenceLimits(age);
  const pages = r.generated_book.pages;
  const oldLong = pages.flatMap((p, i) => splitOld(p.text).map(s => ({ i, s, w: words(s) }))).filter(x => x.w > lim.max);
  const newLong = measureAgeLanguage(pages, age).tooLong;
  findingsBefore += oldLong.length;
  findingsAfter  += newLong.length;
  if (oldLong.length !== newLong.length) {
    booksAffected++;
    if (oldLong.length && !newLong.length) flipped++;
    detail.push({ r, age, lim, oldLong, newLong });
  }
}

console.log(`ספרים שנבדקו            ${books.length}`);
console.log(`"משפטים ארוכים" לפני     ${findingsBefore}`);
console.log(`"משפטים ארוכים" אחרי     ${findingsAfter}`);
console.log(`נעלמו                   ${findingsBefore - findingsAfter}  (${findingsBefore ? Math.round((findingsBefore - findingsAfter) / findingsBefore * 100) : 0}% מהממצאים לא היו משפטים ארוכים)`);
console.log(`ספרים שהמספר שלהם השתנה  ${booksAffected}`);
console.log(`ספרים שעברו מ-FAIL ל-0   ${flipped}  (על הסעיף הזה בלבד)`);

if (detail.length) {
  console.log(`\nהממצאים שנעלמו, אחד אחד — כדי שייראה שאף אחד מהם לא היה משפט ארוך:`);
  for (const d of detail) {
    console.log(`\nספר ${d.r.book_id.slice(0, 8)} · ${d.r.child_name} · גיל ${d.age} · מקסימום ${d.lim.max} מילים · ${String(d.r.created_at).slice(0, 10)}`);
    const stillLong = new Set(d.newLong.map(x => `${x.i}|${x.s}`));
    for (const x of d.oldLong) {
      if (stillLong.has(`${x.i}|${x.s}`)) continue;
      console.log(`  עמ' ${x.i}: נספר ${x.w} מילים —`);
      console.log(`    ${x.s}`);
      console.log(`  ואחרי התיקון: ${splitSentences(x.s).map(s => `(${words(s)}) ${s}`).join("  //  ")}`);
    }
    if (d.newLong.length) console.log(`  נשארו ארוכים באמת: ${d.newLong.map(x => `עמ' ${x.i} ${x.w} מילים`).join(", ")}`);
  }
}

console.log(`\n${bad ? `✗ ${bad} בדיקות נכשלו` : "✓ כל בדיקות היחידה עברו"}`);
process.exit(bad ? 1 : 0);
