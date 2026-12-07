#!/usr/bin/env node
// Owner ruling 2026-12-06: a feminine verb next to a boy's name is only an
// error when the CHILD is the subject. "כשהשמש ירדה, איתן משך בחוט" was being
// rejected as a blocking failure, and it is correct Hebrew — the sun went down.
//
// This proves the fix in both directions, which is the only way a gate is worth
// anything: the correct sentences must stop blocking, AND a real disagreement
// must still block. A check that only stops firing has not been fixed, it has
// been switched off.
//
// `measureGender` is IMPORTED from law3.js, not re-typed here. A re-typed rule
// is a different rule, and then the test proves nothing about the code that
// runs. law3.js is the same module server.js imports.
//
// Usage: node tools/dump-gender-check.mjs

import { measureGender } from '../law3.js';

// Every case is one page of text, so the real tokeniser and the real sentence
// splitter do the work. `want` is the child's gender in the book.
const MUST_NOT_BLOCK = [
  // The measured failure, verbatim from the effort experiment's `low` arm.
  ['בן', 'איתן', 'כשהשמש ירדה, איתן משך בחוט עד שהעפיפון חזר אליו.', 'השמש ירדה — נושא נשי שאינו הילד'],
  ['בן', 'איתן', 'הרוח הגיעה, איתן אחז בחוט חזק יותר.',              'הרוח הגיעה'],
  ['בן', 'איתן', 'אמא הרימה את הקערה, איתן ישב ליד השולחן.',          'אמא הרימה'],
  ['בן', 'איתן', 'העוגה יצאה מהתנור, איתן חיכה שתתקרר.',             'העוגה יצאה'],
  ['בן', 'איתן', 'השלולית הייתה קטנה, איתן קפץ מעליה.',               'השלולית קטנה — שם תואר של השלולית'],
  // Possessive construct: the name touches the verb but does not own it.
  ['בן', 'איתן', 'אמא של איתן אמרה שלום.',                            'אמא של איתן — אמא היא הנושא'],
  ['בן', 'איתן', 'סבתא של איתן קראה לו מהמטבח.',                      'סבתא של איתן'],
  // The two 2026-12-03 incidents — a feminine word ending one sentence just
  // before the name opens the next. Fixed earlier by sentence-aware adjacency;
  // kept here so that fix cannot silently regress.
  ['בן', 'איתן', 'אמא נתנה להם עוגייה גדולה. איתן שבר אותה לשניים.',   'גבול משפט — "גדולה" שייך לעוגייה'],
  ['בן', 'איתן', 'אמא אמרה שהעוגיות מוכנות. איתן הוציא כף עץ.',        'גבול משפט — "אמרה" שייך לאמא'],
  // Mirror case in a girl's book: a masculine verb owned by someone else.
  ['בת', 'נויה', 'כשהכלב רץ, נויה עצרה ליד הגדר.',                    'הכלב רץ — נושא זכרי שאינו הילדה'],
  ['בת', 'נויה', 'אבא של נויה אמר לה לחכות.',                          'אבא של נויה'],
];

const MUST_BLOCK = [
  ['בן', 'איתן', 'איתן הלכה לגן עם העפיפון.',  'איתן הלכה — נושא ודאי, סדר שם-פועל'],
  ['בן', 'איתן', 'איתן צחקה בקול גדול.',        'איתן צחקה'],
  ['בן', 'איתן', 'איתן אמרה שלום לזהבי.',       'איתן אמרה'],
  ['בן', 'איתן', 'הלכה איתן אל ראש הגבעה.',     'פועל בראש משפט ואחריו השם — אין מתחרה'],
  ['בת', 'נויה', 'נויה הלך לגן עם העפיפון.',    'נויה הלך — מראה שגם הכיוון ההפוך נתפס'],
];

const run = (gender, name, text) =>
  measureGender([{ text }], gender, name);

let bad = 0;
console.log('='.repeat(78));
console.log('לא אמור לפסול — עברית נכונה (הפועל שייך למישהו אחר)');
console.log('='.repeat(78));
for (const [gender, name, text, why] of MUST_NOT_BLOCK) {
  const m = run(gender, name, text);
  const ok = m.mismatches.length === 0;
  if (!ok) bad++;
  // The old rule blocked ANY adjacent non-pronoun, so a case that now lands in
  // review with the "צמוד לשם" reason is precisely one the old rule rejected.
  // Derived from the live output rather than from a re-typed copy of the old
  // condition, which no longer exists.
  const wasBlocked = m.review.some(r => r.includes('צמוד לשם, אבל'));
  console.log(`${ok ? '✓' : '✗ נפסל בטעות'}  [${gender}] ${text}`);
  console.log(`     הסיבה: ${why}`);
  if (wasBlocked) console.log(`     לפני התיקון: נפסל. עכשיו: ${m.review.find(r => r.includes('צמוד לשם, אבל')).replace(/^עמ' 0: /, '')}`);
  else if (m.review.length) console.log(`     לעין אנושית: ${m.review.map(r => r.replace(/^עמ' 0: /, '')).join(' | ')}`);
  else console.log('     נקי לגמרי — לא נפסל ולא דורש עין');
  if (!ok) console.log(`     !!! ${m.mismatches.join(' | ')}`);
}

console.log(`\n${'='.repeat(78)}`);
console.log('כן אמור לפסול — אי-התאמה אמיתית של הילד/ה');
console.log('='.repeat(78));
for (const [gender, name, text, why] of MUST_BLOCK) {
  const m = run(gender, name, text);
  const ok = m.mismatches.length > 0;
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗ לא נתפס'}  [${gender}] ${text}`);
  console.log(`     ${why}`);
  console.log(`     ${ok ? m.mismatches.map(r => r.replace(/^עמ' 0: /, '')).join(' | ') : 'שום אי-התאמה לא דווחה — הבדיקה התעוורה'}`);
}

// The limit this fix does NOT remove, stated out loud rather than left for her
// to discover: the gate only ever blocks on ADJACENCY, so a disagreement two
// words from the name is reported to the eye and never blocks. That was true
// before today's change too — it is the checker's standing design (no
// morphological analyser), not a new hole. Printed so the report is honest
// about what "עובר" means.
console.log(`\n${'='.repeat(78)}`);
console.log('הגבול שנשאר — לא נפסל, עובר לעין אנושית');
console.log('='.repeat(78));
for (const [gender, name, text] of [['בן', 'איתן', 'איתן הייתה עייפה מאוד.']]) {
  const m = run(gender, name, text);
  console.log(`[${gender}] ${text}`);
  console.log(`     פסילות: ${m.mismatches.length} · לעין: ${m.review.map(r => r.replace(/^עמ' 0: /, '')).join(' | ') || '—'}`);
  console.log('     "עייפה" רחוק שתי מילים מהשם, ולכן מדווח ולא חוסם. כך היה גם');
  console.log('     לפני התיקון — הבודק חוסם רק על צמידות, בלי מנתח מורפולוגי.');
}

console.log(`\n${bad === 0
  ? `✓ כל ${MUST_NOT_BLOCK.length + MUST_BLOCK.length} המקרים נכונים`
  : `✗ ${bad} מקרים שגויים`}`);
process.exit(bad === 0 ? 0 : 1);
