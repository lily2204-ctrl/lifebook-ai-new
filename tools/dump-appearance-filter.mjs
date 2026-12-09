#!/usr/bin/env node
// Owner ruling 2026-12-07: law 1.3 is about the CHILD. A secondary character is
// allowed and required to carry a fixed described appearance — that is how the
// fox stayed the same fox for twelve pages. And a removal must never leave a
// half-finished description.
//
// Three directions, because a fix proved in one direction has not been proved:
//   1. The child's appearance is still REMOVED. (The law still works.)
//   2. The mother's appearance is KEPT. (The scope fix works.)
//   3. Nothing is left TRUNCATED. (Checked on every case in the file, both
//      lists, by the same detector the live pipeline logs with.)
//
// `stripAppearanceWords` and `findTruncation` are IMPORTED from law1.js, the
// same module server.js imports. The earlier way to test this filter was to
// slice the lines out of server.js with sed and run the copy; a copy is a
// different filter and proves nothing about the code that runs.
//
// Usage: node tools/dump-appearance-filter.mjs

import { stripAppearanceWords, findTruncation, protectAppearance } from '../law1.js';

// Must lose the appearance phrase: it is the hero's. The third field is the
// EXACT sentence that must come out. `findTruncation` only knows the shapes of
// damage it was taught; an exact expectation knows all of them, so a residue
// like "across the nose" or a dangling "a cheerful" fails the test instead of
// waiting to be noticed by eye in a printed book.
const MUST_STRIP = [
  ['Medium shot of the young storybook hero with curly dark hair kneeling by a fence.', 'שיער של הגיבור',
   'Medium shot of the young storybook hero kneeling by a fence.'],
  // "and a bright smile" is the orphaned half of the same appositive, so it
  // leaves with it. No loss: law 1 takes the momentary expression from the scene
  // and never from the photo, and the scene still says what the hero is doing.
  ['Close-up of the young storybook hero, a cheerful toddler with curly dark hair and a bright smile.', 'גם "toddler" וגם השיער',
   'Close-up of the young storybook hero.'],
  ['Wide shot. The young storybook hero runs across the field, blue eyes shining.', 'צבע עיניים של הגיבור',
   'Wide shot. The young storybook hero runs across the field.'],
  // The comma went with the phrase it opened: the lighting survives and attaches
  // to the hero, which is what the sentence meant.
  ['The young storybook hero sits at the table, his round face lit by the oven.', 'צורת פנים',
   'The young storybook hero sits at the table lit by the oven.'],
  ['Full-body shot of the young storybook hero with the same face and hair as the previous page.', 'הצהרת עקביות',
   'Full-body shot of the young storybook hero.'],
  ['Medium shot of the young storybook hero with freckles across the nose, holding a kite.', 'סימן מזהה',
   'Medium shot of the young storybook hero holding a kite.'],
  ['The young storybook hero, olive-skinned, stands by the gate.', 'גוון עור',
   'The young storybook hero stands by the gate.'],
  ['Close-up of the young storybook hero with short dark curls under a woollen hat.', 'התקלה המקורית, אבל על הגיבור',
   'Close-up of the young storybook hero under a woollen hat.'],
  ['Wide establishing shot of a grassy hill. A curly-haired child flies a kite.', 'אין עוגן דמות — ברירת המחדל היא הילד',
   'Wide establishing shot of a grassy hill. A child flies a kite.'],
  ['The hero presses the dough flat, her long blonde braids falling forward.', '"the hero" הוא עוגן גיבור גם בלי "young storybook"',
   'The hero presses the dough flat.'],
  // Verbatim from book 05c74aed page 0. The forbidden words were the ONLY
  // reference to the child, so a plain deletion handed the illustrator a scene
  // with nobody in it: "Wide establishing shot of looking at a poster".
  ['Wide establishing shot of a cheerful toddler with curly dark hair and bright smile, looking at a poster of a superhero in a colorful room.',
   'המילים האסורות היו האזכור היחיד של הילד — מוחלפות בעוגן, לא נמחקות',
   'Wide establishing shot of the young storybook hero looking at a poster of a superhero in a colorful room.'],
  // The other direction of the 2026-12-08 verb fix: a hairstyle noun with only
  // a determiner in front, no adjective run, must still come out.
  ['The young storybook hero looks up from the rug, her curls bouncing.', 'שם עצם עם תווית בלבד — עדיין מוסר',
   'The young storybook hero looks up from the rug.'],
];

// Must KEEP the appearance phrase: it belongs to someone else.
const MUST_KEEP = [
  ['Medium shot across the table in a warmly lit kitchen. The young storybook hero pulls a bowl closer just after the mother, a tall adult woman with short dark curls, sets it down.', 'אמא — המקרה הנמדד מעמ\' 8'],
  ['Full-body shot. The mother, a tall adult woman with short dark curls, stands by the oven.', 'אמא — המקרה הנמדד מעמ\' 10'],
  ['Wide shot of the field. A tiny golden-orange fox cub with dark fur runs alongside.', 'השועל — הדמות החוזרת'],
  ['Close-up on the grandmother, a small woman with grey curly hair, pouring tea.', 'סבתא — והצירוף שהפיל את המסנן בשחזור'],
  ['Medium shot. The young storybook hero waves at the baker, a broad man with a dark beard and olive skin.', 'אופה — אחרי עוגן הגיבור באותו משפט'],
  ['The teacher, a young woman with long black braids, opens the door.', 'מורה'],
  ['A large brown dog with soft shaggy hair waits on the path.', 'כלב'],
  ['The young storybook hero runs ahead. The father, a tall man with short grey hair, follows.', 'אבא — משפט נפרד, העוגן של הגיבור לא חוצה גבול משפט'],
  // Measured on book 411e67a3, 2026-12-08. "curls", "braids" and "braided" are
  // hairstyle nouns AND everyday verbs, and the bare pattern ate the verb: the
  // illustrator received "Pip up against the teddy bear on the hero's knee".
  // A removal that destroys a verb is the same defect as a truncated phrase.
  ['Close-up, from high above. Pip curls up against the teddy bear on the young storybook hero\'s knee and closes both eyes.',
   'הפועל "curls up" — התקלה הנמדדת בספר 411e67a3'],
  ['The grey kitten curls around the young storybook hero\'s ankle on the rug.', 'הפועל "curls around"'],
  ['The older girl braids a crown of grass while she waits by the gate.', 'הפועל "braids"'],
  ['The river braided into three channels below the bridge.', 'הפועל "braided"'],
];

// The structural guarantee, not a grammar guess: a cast look that law 4 splices
// in by code is wrapped and can never be filtered, whatever the sentence looks
// like around it.
const MUST_KEEP_PROTECTED = [
  [`Medium shot in the kitchen. ${protectAppearance('a tall woman with short dark curls and warm brown eyes')} sets the bowl down beside the young storybook hero.`,
   'מראה קבוע שהמנוע הדביק — מוגן במבנה, לא בניחוש'],
];

let bad = 0;
const line = (n = 78) => '='.repeat(n);

console.log(line());
console.log('1. מראה של הילד — חייב להוסר');
console.log(line());
for (const [text, why, expect] of MUST_STRIP) {
  const r = stripAppearanceWords(text);
  const stripped = r.removed.length > 0;
  const clean = r.text === expect;
  if (!stripped || !clean) bad++;
  console.log(`${!stripped ? '✗ לא הוסר' : clean ? '✓' : '✗ נשארה שארית'}  ${why}`);
  console.log(`     לפני : ${text}`);
  console.log(`     אחרי : ${r.text}`);
  console.log(`     הוסר : ${r.removed.join(' | ') || '— כלום !!!'}`);
  if (r.spared.length) console.log(`     נשמר : ${r.spared.join(' | ')}`);
  if (stripped && !clean) console.log(`     !!! ציפיתי : ${expect}`);
}

console.log(`\n${line()}`);
console.log('2. מראה של דמות משנה — חייב להישמר');
console.log(line());
for (const [text, why] of [...MUST_KEEP, ...MUST_KEEP_PROTECTED]) {
  const r = stripAppearanceWords(text);
  const ok = r.removed.length === 0;
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗ הוסר בטעות'}  ${why}`);
  console.log(`     אחרי : ${r.text}`);
  if (r.spared.length) console.log(`     נשמר : ${r.spared.join(' | ')}`);
  if (!ok) console.log(`     !!! הוסר: ${r.removed.join(' | ')}`);
}

console.log(`\n${line()}`);
console.log('3. אין תיאור קטוע — נבדק על כל המקרים בשני הכיוונים');
console.log(line());
let truncated = 0;
for (const [text, why] of [...MUST_STRIP, ...MUST_KEEP, ...MUST_KEEP_PROTECTED]) {
  const r = stripAppearanceWords(text);
  const hits = findTruncation(r.text);
  if (hits.length) {
    truncated++; bad++;
    console.log(`✗ קטוע  ${why}`);
    console.log(`     ${r.text}`);
    console.log(`     השאריות: ${hits.join(' | ')}`);
  }
}
console.log(truncated === 0
  ? `✓ אף אחד מ-${MUST_STRIP.length + MUST_KEEP.length + MUST_KEEP_PROTECTED.length} המקרים לא השאיר תיאור קטוע`
  : `✗ ${truncated} מקרים קטועים`);

// The detector itself, in both directions. A detector that fires on correct
// English would have turned the law 1.3 log into noise nobody reads — exactly
// what happened to the gender gate — so it is measured, not assumed.
console.log(`\n${line()}`);
console.log('3ב. גלאי הקטיעה עצמו — חייב לצרוח על נזק ולשתוק על עברית/אנגלית שלמה');
console.log(line());
const DETECTOR = [
  [true,  'The mother, a tall adult woman with short dark, sets it down.', 'הנזק האמיתי מעמ\' 8'],
  [true,  'A woman with long dark.',                                       'ריצת תארים שנקטעה'],
  [true,  'The hero waves, with.',                                         'מילת קישור ערומה'],
  [false, 'Medium shot of the hero in the kitchen, filled with warm light.', 'אנגלית שלמה — התקלה שהגלאי דיווח עליה בטעות על ספר 1b0bf073'],
  [false, 'A room filled with soft light.',                                 'אנגלית שלמה'],
  [false, 'The teacher, a young woman with long black braids, opens the door.', 'תיאור שלם של דמות משנה'],
];
for (const [shouldFire, text, why] of DETECTOR) {
  const hits = findTruncation(text);
  const ok = (hits.length > 0) === shouldFire;
  if (!ok) bad++;
  console.log(`${ok ? '✓' : shouldFire ? '✗ לא נתפס' : '✗ התראת שקר'}  ${why}`);
  console.log(`     ${text}`);
  console.log(`     ${hits.length ? `דווח: ${hits.join(' | ')}` : 'לא דווח'}`);
}
console.log('הגבול של הגלאי: ריצה של מילה אחת שהיא גם שם עצם ("with grey,") לא');
console.log('מדווחת, כי "painted with grey." היא אנגלית שלמה. זה המחיר של ביטול');
console.log('התראות השקר, והמסנן עצמו כבר לא מייצר את הצורה הזאת — "grey" נכנסה');
console.log('לרשימת תארי השיער, ולכן כל הצירוף יוצא יחד.');

// The exact two prompts that reached the illustrator in the test book, verbatim
// from the log, so the report shows the defect being undone rather than asserts it.
console.log(`\n${line()}`);
console.log('4. שני הפרומפטים שבאמת נשלחו לאיור בספר הבדיקה');
console.log(line());
for (const [page, text] of [
  [8, "Medium shot across the table in a warmly lit kitchen. The young storybook hero pulls a bowl of cookie dough closer with both hands just after the mother, a tall adult woman with short dark curls, sets it down. A tiny golden-orange fox cub with dark paws stands on a chair beside the table."],
  [10, "Full-body shot from beside the warm kitchen table. The young storybook hero sits on a wide chair next to a tiny golden-orange fox cub. The mother, a tall adult woman with short dark curls, stands by the oven."],
]) {
  const r = stripAppearanceWords(text);
  console.log(`עמ' ${page}`);
  console.log(`  מה נשלח אז : ...a tall adult woman with short dark, sets it down...`);
  console.log(`  מה יישלח עכשיו : ${r.text}`);
  console.log(`  הוסר: ${r.removed.length} · נשמר: ${r.spared.length} · קטוע: ${findTruncation(r.text).length}`);
}

// Stated out loud rather than left to be discovered.
console.log(`\n${line()}`);
console.log('הגבולות שהתיקון לא מסיר');
console.log(line());
console.log('· ההכרעה "של מי התיאור" נשענת על רשימת שמות דמויות. דמות שלא ברשימה');
console.log('  (״הדייג״, ״הליצן״) תאבד את המראה שלה — זה הכיוון הבטוח, והוא מדווח');
console.log('  בלוג ולא מוסתר. מה שמחזיר לה את המראה הוא המראה הקבוע שחוק 4');
console.log('  מדביק בקוד, ועליו המסנן לא חל כלל — מבנה, לא ניחוש.');
console.log('· "boy", "girl", "child", "kid", "baby" אינם עוגן של דמות אחרת בכוונה:');
console.log('  אלה המילים שהפרומפט אוסר על הגיבור, ולכן סביר יותר שהן הגיבור');
console.log('  במסווה. דמות משנה שהיא ילד תאבד כאן את התיאור ותקבל אותו מהמראה');
console.log('  הקבוע. להתיר אותן היה מעביר את צבע השיער של הילד עצמו.');
console.log('· גבול משפט הוא הגבול: תיאור שמופרד מהדמות שלו בנקודה לא ישויך לה.');

console.log(`\n${bad === 0
  ? `✓ כל ${MUST_STRIP.length + MUST_KEEP.length + MUST_KEEP_PROTECTED.length} המקרים נכונים בשלושת הכיוונים`
  : `✗ ${bad} כשלים`}`);
process.exit(bad === 0 ? 0 : 1);
