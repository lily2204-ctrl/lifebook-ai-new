#!/usr/bin/env node
// Owner ruling 2026-12-07, requirement 14 of law 3: when another character acted
// in the previous sentence, the next sentence returns to the child's NAME, not to
// "הוא"/"היא". The line she rejected: "אמא פתחה את הסל. הוא שם בפנים את המלפפון."
//
// She asked whether this one can be checked in code — and if so, it blocks. It
// can, and this file is the evidence, in BOTH directions: the sentences that are
// fine must not block, and the real failure must block. A gate proved in one
// direction only is not proved.
//
// `measurePronounClarity` is IMPORTED from law3.js, never re-typed. A re-typed
// rule is a different rule and the test would prove nothing about the code that
// actually runs.
//
// Usage: node tools/dump-pronoun-clarity.mjs

import { measurePronounClarity } from '../law3.js';

const CHILD = 'נועם';
// The real cast of test book א — declared by the writer, which is the only
// reason this check is allowed to block. It does not guess who is in the scene.
const CAST = [
  { id: 'bear', nameInStory: 'הדובי', companion: true },
  { id: 'mom',  nameInStory: 'אמא' },
  { id: 'gadi', nameInStory: 'גדי', metInStory: true },
];

const MUST_NOT_BLOCK = [
  ['נועם לקח את הדובי. הוא שם אותו בסל.',
   'הילד פעל במשפט הקודם — הכינוי חוזר אליו ולא מעבר לדמות אחרת'],
  ['אמא פתחה את הסל, ונועם שם בפנים את המלפפון. הוא סגר אותו.',
   'אמא ונועם באותו משפט — השם האחרון שפעל הוא של הילד'],
  ['גדי הושיט את המטאטא. נועם אחז בידית.',
   'אין כינוי בפתח משפט — זה בדיוק הניסוח שהכלל מבקש'],
  ['הוא רץ אל הגדר. הוא עצר ליד השער.',
   'שני המשפטים על הילד, אף דמות אחרת לא הוזכרה לפני כן'],
  ['אמא קראה לו מהמטבח.',
   'משפט אחד בעמוד — אין "משפט קודם" בכלל'],
  ['הדובי נפל מהסל. הוא התכופף והרים אותו.',
   'מלווה — אבל גם מלווה הוא דמות מוכרזת, ולכן המקרה הזה כן נבדק',
   'FLAGGED-ON-PURPOSE'],
];

const MUST_BLOCK = [
  ['אמא פתחה את הסל. הוא שם בפנים את המלפפון.',
   'השורה שנפסלה על ידי הבעלים, מילה במילה'],
  ['גדי הביא את המטאטא. הוא משך את המפה מהענף.',
   'גדי פעל, והכינוי קופץ מעליו אל הילד'],
  ['אמא ישבה על השמיכה. היא הסתכלה על העץ.',
   'גם בספר של בת זה נתפס — הכינוי מגיע מעבר לאמא'],
  ['הדובי ישב בסל. אמא קמה. הוא הלך אחריה.',
   'שלושה משפטים — נבדק הזוג האחרון, שבו אמא מופיעה לפני הכינוי'],
];

const run = text => measurePronounClarity([{ text }], CHILD, CAST);

let bad = 0;
const line = '='.repeat(78);

console.log(line);
console.log('לא אמור לחסום');
console.log(line);
for (const [text, why, mark] of MUST_NOT_BLOCK) {
  const m = run(text);
  const expected = mark === 'FLAGGED-ON-PURPOSE';
  const ok = (m.hits.length > 0) === expected;
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗ נחסם בטעות'}  ${text}`);
  console.log(`     ${why}`);
  if (m.hits.length) console.log(`     נתפס: "${m.hits.map(h => `${h.other}" במשפט הקודם, ואחריו "${h.pronoun}"`).join(' | ')}`);
}

console.log(`\n${line}`);
console.log('כן אמור לחסום');
console.log(line);
for (const [text, why] of MUST_BLOCK) {
  const m = run(text);
  const ok = m.hits.length > 0;
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗ לא נתפס'}  ${text}`);
  console.log(`     ${why}`);
  console.log(`     ${ok
    ? m.hits.map(h => `"${h.prev} | ${h.cur}" — "${h.other}" במשפט הקודם, ואחריו "${h.pronoun}"`).join(' | ')
    : 'שום כשל לא דווח — הבדיקה התעוורה'}`);
}

// The third direction, and the one that matters most for honesty: a book with no
// declared cast. The check cannot run, and it must SAY so instead of returning a
// clean result that reads like a pass.
console.log(`\n${line}`);
console.log('"לא רצה" — חייב להיראות שונה מ"עבר"');
console.log(line);
for (const [label, cast, name] of [
  ['בלי רשימת דמויות (ספר תבנית, או ספר מלפני חוק 4)', undefined, CHILD],
  ['רשימה ריקה',                                        [],        CHILD],
  ['בלי שם הילד',                                       CAST,      ''],
]) {
  const m = measurePronounClarity(
    [{ text: 'אמא פתחה את הסל. הוא שם בפנים את המלפפון.' }], name, cast);
  const ok = m.ran === false && m.hits.length === 0;
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'}  ${label}`);
  console.log(`     ran=${m.ran} · כשלים=${m.hits.length} · נבדקו=${m.tested}`);
  console.log('     אותו משפט פסול בדיוק — ועכשיו הוא עובר. לכן הדוח מדפיס');
  console.log('     "לא רצה" במפורש ולא שורה ריקה.');
}

// What it misses, stated out loud rather than left for her to discover.
console.log(`\n${line}`);
console.log('מה הבדיקה מפספסת — לא נחסם, הולך לעין');
console.log(line);
for (const [text, why] of [
  ['היא פתחה את הסל. הוא שם בפנים את המלפפון.',
   'הדמות האחרת הוזכרה בכינוי ולא בשם — אין שם מוכרז לתפוס'],
  ['אמא פתחה את הסל, והוא שם בפנים את המלפפון.',
   'הכינוי בתוך המשפט ולא בפתחו — נבדק רק מקום הנושא'],
]) {
  const m = run(text);
  console.log(`${m.hits.length ? '(נתפס)' : '(מפוספס)'}  ${text}`);
  console.log(`     ${why}`);
}

console.log(`\n${bad === 0
  ? `✓ כל ${MUST_NOT_BLOCK.length + MUST_BLOCK.length + 3} המקרים נכונים`
  : `✗ ${bad} מקרים שגויים`}`);
process.exit(bad === 0 ? 0 : 1);
