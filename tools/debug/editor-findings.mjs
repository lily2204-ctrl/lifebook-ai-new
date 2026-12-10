// The pre-edit findings handed to the editor — owner ruling 2026-12-10:
// "מאשרת לתת לו את מדידת חוק 3 מלפני העריכה, כדי שיידע אילו עמודים כבר נקיים."
//
// The dangerous half of this feature is not the listing, it is the sentence
// "these pages are clean, leave them alone". If a finding exists that the
// attribution cannot pin to a page, that sentence tells the editor not to fix
// something the gate itself found. So most of what follows is the NEGATIVE
// direction: every way the "clean" list is allowed to be withheld.
//
// It runs against a twelve-page book that MEASURES CLEAN (_fixture-clean-book
// .mjs) rather than a three-page toy, because a toy fails on page count, page
// length and duplicate openings at once and so cannot test attribution at all.
// Each case injects exactly ONE defect into that clean book and asks two
// questions: did the finding land on the right page, and did the clean list
// lose exactly that page and no other.
//
// Offline and free. No model call, no money.
//
//   node tools/debug/editor-findings.mjs
import {
  measure as measureLaw3, editorPageNotes, editorFindingsBlock, buildEditorPrompt,
} from "../../law3.js";
import { CLEAN_BOOK, CHILD } from "./_fixture-clean-book.mjs";

let bad = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? "✓" : "✗ BUG"}  ${name}${ok ? "" : `  (קיבלנו ${JSON.stringify(got)}, ציפינו ${JSON.stringify(want)})`}`);
};
const { childName, childAge, childGender } = CHILD;
const look = story => {
  const m = measureLaw3(story, childName, childGender, childAge);
  return { m, n: editorPageNotes(m, story.pages) };
};
// One page replaced, everything else untouched.
const withPage = (i, text) => ({
  ...CLEAN_BOOK,
  pages: CLEAN_BOOK.pages.map((p, j) => (j === i ? { ...p, text } : p)),
});

// ── 0. the fixture is clean — asserted, not assumed ─────────────────────────
console.log("── 0. הספר שעליו נבדק הכל — נקי באמת ──");
const base = look(CLEAN_BOOK);
base.m.failures.forEach(f => console.log(`  (כשל בבסיס: ${f})`));
check("הספר עובר את חוק 3 במלואו", base.m.blocking, true);
check("אין ממצא על אף עמוד", [...base.n.byPage.keys()], []);
check("אין ממצא חסר-עמוד", base.n.unplaced, []);
check("כל שנים עשר העמודים מוצהרים נקיים", base.n.clean.length, 12);
check("ולכן יש רשימת נקיים", base.n.trustworthy, true);

// ── 1. a page-level finding lands on its page, and takes only it off ───────
console.log("\n── 1. ממצא עמוד נופל על העמוד שלו, ומוריד רק אותו מהרשימה ──");
{
  // "סנטר" is on the hard-word list. One word, on page 6, nothing else moved.
  const s = withPage(6, CLEAN_BOOK.pages[6].text.replace("על הגדר", "על הסנטר"));
  const { n } = look(s);
  check("הממצא על עמוד 6", [...n.byPage.keys()], [6]);
  check("וזאת מילה קשה", n.byPage.get(6).some(x => x.includes('מילה קשה "הסנטר"') || x.includes("סנטר")), true);
  check("אחד עשר העמודים האחרים נשארו נקיים", n.clean.length, 11);
  check("עמוד 6 יצא מהרשימה", n.clean.includes(6), false);
  check("ורשימת הנקיים עדיין נמסרת", n.trustworthy, true);
}

// ── 2. the whole-book findings get RE-LOCATED, not dropped ─────────────────
// Emotion labels, narrator calls and present-tense narration are all found
// over the twelve page texts JOINED TOGETHER and carry no page index. This is
// the case that, if mishandled, announces a page as clean while the gate is
// blocking on a word inside it.
console.log("\n── 2. ממצא שנמדד על כל הספר — מאותר לעמוד, לא נזרק ──");
for (const [label, gateWord, i, text] of [
  ["תווית רגש",  "תוויות רגש",  3, "הבריח היה גבוה ממאיה. היא הייתה שמחה מאוד ומשכה אותו הצידה. השער נפתח לאט וגרד על האבנים. מצד שני של השער התחיל שדה עם עשב ארוך עד הברכיים."],
  ["קריאת מספר", "קריאות מספר", 9, "אחרי זמן מה קמה מאיה מהברכיים. המכנסיים שלה נרטבו מהטל! היא ניגבה אותם בכף היד ולא אמרה כלום. סבתא חנה קראה לה מהספסל, ושתיהן הלכו חזרה בשביל הצר."],
  ["הווה בקריינות", "הווה בקריינות", 7, "על הגדר היה קן מענפים דקים. שלושה גוזלים פתחו מקורים צהובים בלי קול. מאיה יושבת על הברכיים ומביטה בהם מקרוב. היא לא נגעה בקן, כי סבתא חנה ביקשה ממנה."],
]) {
  const s = withPage(i, text);
  const { m, n } = look(s);
  const hit = [...n.byPage.entries()].filter(([, v]) => v.some(x => x.includes(label))).map(([j]) => j);
  check(`${label} — הבודק מצא אותו`, m.failures.some(f => f.includes(gateWord)), true);
  check(`${label} — יוחס לעמוד ${i}, העמוד שהוא בו`, hit, [i]);
  check(`${label} — עמוד ${i} אינו מוצהר נקי`, n.clean.includes(i), false);
  check(`${label} — אחד עשר האחרים כן`, n.clean.length, 11);
  check(`${label} — לא נשאר ממצא בלי עמוד`, n.unplaced, []);
  check(`${label} — ורשימת הנקיים עדיין נמסרת`, n.trustworthy, true);
  check(`${label} — הבלוק מדפיס את זה על עמוד ${i}`,
    new RegExp(`עמוד ${i}: [^\\n]*${label}`).test(editorFindingsBlock(m, s.pages, childAge)), true);
}

// ── 3. a finding that CANNOT be pinned withholds the clean list entirely ───
console.log("\n── 3. ממצא שאי אפשר לייחס לעמוד — מבטל את רשימת הנקיים כולה ──");
{
  const b = base.m;
  const show = (what, m) => {
    const n = editorPageNotes(m, CLEAN_BOOK.pages);
    check(`${what} — אין רשימת נקיים`, n.trustworthy, false);
    check(`${what} — הסיבה נאמרת`, n.unplaced.length > 0, true);
    check(`${what} — ואין אף עמוד שהוצהר נקי בפועל`,
      editorFindingsBlock(m, CLEAN_BOOK.pages, childAge).includes("העמודים שהבודק לא מצא בהם דבר"), false);
    return n;
  };

  // (א) a book that is not twelve pages. Nothing the editor can do about it,
  // and it must not let eleven pages be called clean.
  const eleven = { ...CLEAN_BOOK, pages: CLEAN_BOOK.pages.slice(0, 11) };
  const n11 = editorPageNotes(measureLaw3(eleven, childName, childGender, childAge), eleven.pages);
  check("ספר בן 11 עמודים — ממצא בלי עמוד", n11.unplaced.includes("11/12 עמודים"), true);
  check("ספר בן 11 עמודים — אין רשימת נקיים", n11.trustworthy, false);

  // (ב) over the limit on AVERAGE while no single sentence is over the
  // maximum. It can only be fixed by splitting sentences on pages that have no
  // finding of their own, so it cancels the list by construction.
  const n2 = show("ממוצע משפט מעל התקן", { ...b, ageLang: { ...b.ageLang, mean: 99 } });
  check("  והנימוק מזכיר את הממוצע", n2.unplaced.some(s => s.includes("ממוצע המשפט")), true);

  // (ג) a gender label whose format stopped matching. Attribution parses
  // `עמ' N:` out of a string built elsewhere in law3.js — if that format ever
  // changes this must degrade to "no clean list", never to a guess.
  show("תווית מין בפורמט לא מוכר", { ...b, gender: { ...b.gender, mismatches: ['page 3: "הלך"'] } });

  // (ד) a page index outside the book.
  const n4 = show("אינדקס מחוץ לטווח", { ...b, ageLang: { ...b.ageLang, hard: [{ i: 77, w: "סנטר" }] } });
  check("  והוא לא נכתב על אף עמוד", [...n4.byPage.keys()], []);

  // (ה) a whole-book finding that no single page reproduces — what happens when
  // stripDialogue strips differently over the joined text than page by page.
  // Reported without a page, never dropped.
  const n5 = show("ממצא שאף עמוד לבדו אינו משחזר", { ...b, emotion: ["התרגשה"] });
  check("  ונאמר שהוא נמצא על הספר כולו ולא על עמוד",
    n5.unplaced.some(s => s.includes("על הספר כולו ולא על עמוד בודד")), true);
}

// ── 4. the framing gate is deliberately NOT handed over ────────────────────
// It measures the distribution of framings across `imagePrompt` — a field the
// editor is never sent and structurally cannot change. Listing it would make
// her hunt for something invisible, and worse, would cancel the clean list on
// a failure she is not allowed to touch.
console.log("\n── 4. שער המסגור במכוון אינו נמסר — הוא על imagePrompt ──");
{
  const s = { ...CLEAN_BOOK, pages: CLEAN_BOOK.pages.map(p => ({ ...p, imagePrompt: "close-up, a garden" })) };
  const { m, n } = look(s);
  check("הבודק אכן נכשל במסגור", m.failures.some(f => f.includes("שער מסגור")), true);
  check("אבל זה לא מופיע כממצא על שום עמוד", [...n.byPage.keys()], []);
  check("ולא כממצא חסר-עמוד", n.unplaced, []);
  check("ולכן רשימת הנקיים נשארת שלמה", n.clean.length, 12);
  check("והמילה 'מסגור' לא נכנסה לפרומפט", /מסגור/.test(editorFindingsBlock(m, s.pages, childAge)), false);
}

// ── 5. the title is a finding, but not a page ──────────────────────────────
console.log("\n── 5. הכותרת — ממצא אמיתי שאינו עמוד ──");
{
  const s = { ...CLEAN_BOOK, title: "מאיה, הקן, הגדר והציפור החומה של הבוקר" };
  const { m, n } = look(s);
  check("הבודק נכשל בכותרת", m.title.pass, false);
  check("הממצא נרשם כגלובלי", n.global.length > 0, true);
  check("לא הודבק לאף עמוד", [...n.byPage.keys()], []);
  check("ואינו מבטל את רשימת הנקיים", [n.trustworthy, n.clean.length], [true, 12]);
  check("הבלוק מדפיס אותו תחת 'הכותרת'", /הכותרת: /.test(editorFindingsBlock(m, s.pages, childAge)), true);
}

// ── 6. no measurement handed in → byte-for-byte the prompt we had before ───
console.log("\n── 6. בלי מדידה — הפרומפט זהה בתו ובתו למה שהיה ──");
{
  const child = { childName, childAge, childGender, bookLanguage: "he" };
  const without = buildEditorPrompt({ story: CLEAN_BOOK, ...child });
  const with_   = buildEditorPrompt({ story: CLEAN_BOOK, ...child, measurement: base.m });
  check("בלי מדידה — אין שום בלוק ממצאים", /מה שהבודק מצא/.test(without), false);
  check("עם מדידה — הבלוק שם", /מה שהבודק מצא/.test(with_), true);
  check("הבלוק הוא התוספת היחידה",
    with_.replace(editorFindingsBlock(base.m, CLEAN_BOOK.pages, childAge), "") === without, true);
  console.log(`  אורך הפרומפט: ${without.length} → ${with_.length} תווים (+${with_.length - without.length})`);
}

// ── what the editor actually reads ─────────────────────────────────────────
console.log("\n── הבלוק כפי שהעורכת תראה אותו ──");
console.log("על ספר נקי:");
console.log(editorFindingsBlock(base.m, CLEAN_BOOK.pages, childAge).split("\n").map(s => `  │ ${s}`).join("\n"));
{
  const s = withPage(6, CLEAN_BOOK.pages[6].text.replace("על הגדר", "על הסנטר"));
  const { m } = look(s);
  console.log("על ספר עם ממצא אחד:");
  console.log(editorFindingsBlock(m, s.pages, childAge).split("\n").map(x => `  │ ${x}`).join("\n"));
}

console.log(`\n${bad ? `✗ ${bad} בדיקות נכשלו` : "✓ כל הבדיקות עברו"}`);
process.exit(bad ? 1 : 0);
