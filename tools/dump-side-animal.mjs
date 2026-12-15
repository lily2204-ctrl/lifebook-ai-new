#!/usr/bin/env node
// Proof for the side-animal DRAW and the background-kind memory — owner order
// 2026-12-14, after the invented kitten came back as "פיפ" in two books and
// "כפתור" in a third. Both directions, like every gate: each exclusion is shown
// excluding, and shown NOT excluding what it has no business touching.
//
// The randomness is driven, not trusted: a fixed-value rand() walks the whole
// 0–1 range, so "never drawn" means never across every position the lottery
// could land on, not "did not happen this run".
//
// No API call. This file is free and offline.
//
// Usage: node tools/dump-side-animal.mjs

import {
  SIDE_ANIMALS, SIDE_ANIMAL_NAMES, BACKGROUND_KINDS,
  drawSideAnimal, backgroundKindsToAvoid,
} from '../variety.js';
import { directorRules, TOO_SMALL, MAX_SAME_BACKGROUND_KIND } from '../director.js';

const line = '='.repeat(78);
let bad = 0;
let total = 0;

function check(ok, label, detail) {
  total++;
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'}  ${label}`);
  if (detail) console.log(`     ${detail}`);
}

// Every value the lottery can land on: rand() fixed at each of N points across
// [0,1). With pools of at most 12, 48 points cover every index several times.
function allDraws(args) {
  const out = [];
  for (let i = 0; i < 48; i++) out.push(drawSideAnimal({ ...args, rand: () => i / 48 }));
  return out;
}

const STORY = {
  title: 'נועם והגשר',
  subtitle: 'ספר על אומץ',
  pages: Array.from({ length: 12 }, (_, i) => ({ text: `נועם הלך הלאה. עמוד ${i}.` })),
};

// ── 0. the lists themselves ─────────────────────────────────────────────────
console.log(line);
console.log('הרשימות — כל ערך חייב לעבור את שערי הבמאי הקיימים מראש');
console.log(line);
check(SIDE_ANIMALS.every(a => !TOO_SMALL.test(a.en)),
  `כל ${SIDE_ANIMALS.length} הסוגים גדולים מספיק — אף אחד אינו ברשימת "קטן מדי להדפסה"`);
check(SIDE_ANIMAL_NAMES.every(n => /[\u0590-\u05FF]/.test(n.he) && /^[A-Za-z]+$/.test(n.en)),
  `כל ${SIDE_ANIMAL_NAMES.length} השמות: עברית לבעלים, תעתיק לטיני למאייר — שער ה"שם בעברית" לא ייפול על שם מוגרל`);
check(Object.keys(BACKGROUND_KINDS).every(k => k === k.toLowerCase()),
  'כל מפתחות הסוגים באותיות קטנות — parseDirection מוריד לאותיות קטנות, וסוג שלא יימצא ברשימה בגלל אות גדולה היה שער שחוסם הכל');
check(Object.keys(BACKGROUND_KINDS).length * MAX_SAME_BACKGROUND_KIND >= 12,
  `${Object.keys(BACKGROUND_KINDS).length} סוגים × תקרה ${MAX_SAME_BACKGROUND_KIND} ≥ 12 — התקרה בת-קיום`);
console.log('');
for (const a of SIDE_ANIMALS) console.log(`  ${a.he.padEnd(10)} ${a.en}`);
console.log('');
console.log(`  שמות: ${SIDE_ANIMAL_NAMES.map(n => n.he).join(', ')}`);

// ── 1. the memory excludes ──────────────────────────────────────────────────
console.log(`\n${line}`);
console.log('הזיכרון בין ספרים — מה שהיה בספרים האחרונים לא מוגרל שוב');
console.log(line);
{
  const recent = [
    { sideAnimal: 'kitten', sideAnimalNameHe: 'תות' },
    { sideAnimal: 'duckling', sideAnimalNameHe: 'כפתור' },
  ];
  const draws = allDraws({ story: STORY, recent });
  check(draws.every(d => d.type !== 'kitten' && d.type !== 'duckling'),
    'חתלתול וברווזון היו בספרים האחרונים — אף הגרלה אינה מחזירה אותם',
    `הוגרלו: ${[...new Set(draws.map(d => d.typeHe))].join(', ')}`);
  check(draws.every(d => d.nameHe !== 'תות' && d.nameHe !== 'כפתור'),
    '"תות" ו"כפתור" היו בספרים האחרונים — אף הגרלה אינה מחזירה אותם',
    `הוגרלו: ${[...new Set(draws.map(d => d.nameHe))].join(', ')}`);
  check(draws.every(d => !d.notes.length), 'ובלי שום הערת מצוקה — המאגר רחוק ממיצוי');
}
{
  // The other direction: an empty memory excludes nothing.
  const draws = allDraws({ story: STORY, recent: [] });
  check(new Set(draws.map(d => d.type)).size === SIDE_ANIMALS.length,
    'בלי זיכרון — כל תשעת הסוגים נגישים להגרלה',
    `${new Set(draws.map(d => d.type)).size} מתוך ${SIDE_ANIMALS.length}`);
}
{
  // Exhausted pool: every type used recently → full list, said out loud.
  const recent = SIDE_ANIMALS.map(a => ({ sideAnimal: a.id }));
  const draws = allDraws({ story: STORY, recent });
  check(draws.every(d => SIDE_ANIMALS.some(a => a.id === d.type))
     && draws.every(d => d.notes.some(n => n.includes('מאגר סוגי החיות מוצה'))),
    'כל תשעת הסוגים בזיכרון — ההגרלה חוזרת לרשימה המלאה ואומרת זאת בקול',
    draws[0].notes.join(' | '));
}
{
  const recent = SIDE_ANIMAL_NAMES.map(n => ({ sideAnimalNameHe: n.he }));
  const draws = allDraws({ story: STORY, recent });
  check(draws.every(d => d.notes.some(n => n.includes('מאגר השמות מוצה'))),
    'כל שנים-עשר השמות בזיכרון — אותו דין, בקול',
    draws[0].notes.join(' | '));
}

// ── 2. the book's own text excludes ─────────────────────────────────────────
console.log(`\n${line}`);
console.log('הטקסט של הספר עצמו — שם או סוג שכבר כתובים בו עומדים בצד');
console.log(line);
{
  // A story that already has a kitten of its own must not get a second, silent
  // one in the pictures — and "כפתור" in the words would make the director's
  // own name-in-text gate fail the book with no retry that can fix it.
  const story = { ...STORY, pages: [{ text: 'נועם מצא חתלתול קטן ולחץ על הכפתור.' }, ...STORY.pages.slice(1)] };
  const draws = allDraws({ story });
  check(draws.every(d => d.type !== 'kitten'),
    'בטקסט יש חתלתול — הסוג "חתלתול" אינו מוגרל',
    `הוגרלו: ${[...new Set(draws.map(d => d.typeHe))].join(', ')}`);
  check(draws.every(d => d.nameHe !== 'כפתור'),
    'בטקסט כתוב "כפתור" (סתם כפתור של חולצה) — השם "כפתור" אינו מוגרל');
}
{
  // The English transliteration is excluded on a word boundary, not a substring.
  const draws = allDraws({ story: STORY, storyIdea: 'a boy named Tut goes to the sea' });
  check(draws.every(d => d.nameEn !== 'Tut'),
    'ברעיון הסיפור מופיע "Tut" — התעתיק אינו מוגרל');
  const draws2 = allDraws({ story: STORY, storyIdea: 'a tutu dress for the recital' });
  check(draws2.some(d => d.nameEn === 'Tut'),
    '"tutu" אינו "Tut" — גבול מילה, לא תת-מחרוזת');
}
{
  // When every free name is in the text, the draw says so instead of hanging.
  const everyName = SIDE_ANIMAL_NAMES.map(n => n.he).join(' ');
  const story = { ...STORY, pages: [{ text: everyName }, ...STORY.pages.slice(1)] };
  const draws = allDraws({ story });
  check(draws.every(d => d.notes.some(n => n.includes('כל השמות הפנויים מופיעים בטקסט'))),
    'כל השמות מופיעים בטקסט — ההגרלה ממשיכה ומתריעה שהשער עלול ליפול, בקול',
    draws[0].notes.filter(n => n.includes('השמות')).join(' | '));
}

// ── 3. the avoid list for the kinds ─────────────────────────────────────────
console.log(`\n${line}`);
console.log('רשימת ה"הימנע" של סוגי חיי הרקע — הזיכרון הרך');
console.log(line);
const K = Object.keys(BACKGROUND_KINDS);
{
  const avoid = backgroundKindsToAvoid([
    { backgroundKinds: [K[0], K[1]] },
    { backgroundKinds: [K[1], K[2]] },
  ]);
  check(avoid.join('|') === [K[0], K[1], K[2]].join('|'),
    'חדש-קודם-לישן, בלי כפילויות',
    avoid.map(k => BACKGROUND_KINDS[k]).join(', '));
}
{
  // Junk in the memory must not reach the prompt.
  const avoid = backgroundKindsToAvoid([{ backgroundKinds: ['space aliens', K[3]] }]);
  check(avoid.length === 1 && avoid[0] === K[3],
    'סוג שאינו ברשימה הסגורה אינו נכנס לרשימת ההימנעות');
}
{
  // The stop: at least 4 kinds always stay free. Recent books covering
  // everything produce an avoid list of 6, never 10.
  const avoid = backgroundKindsToAvoid([{ backgroundKinds: K }]);
  check(avoid.length === K.length - 4,
    `זיכרון שמכסה את כל הרשימה נעצר ב-${K.length - 4} — לפחות 4 סוגים נשארים חופשיים, אחרת ההנחיה בלתי-ניתנת-לביצוע`,
    `הימנע: ${avoid.map(k => BACKGROUND_KINDS[k]).join(', ')}`);
}
{
  check(backgroundKindsToAvoid([]).length === 0, 'בלי זיכרון — אין רשימת הימנעות');
}

// ── 4. the prompt carries the draw ──────────────────────────────────────────
console.log(`\n${line}`);
console.log('הפרומפט של הבמאי — ההגרלה כתובה בו, ובלעדיה הוא כפי שהיה');
console.log(line);
const SIDE = { type: 'duckling', typeEn: 'duckling', typeHe: 'ברווזון', nameEn: 'Pilpel', nameHe: 'פלפל' };
{
  const p = directorRules({ sideAnimal: SIDE, avoidKinds: [K[0], K[2]] });
  check(p.includes('"Pilpel"') && p.includes('"פלפל"') && p.includes('It is a duckling'),
    'עם הגרלה: השם, השם העברי והסוג כתובים בפרומפט במפורש');
  check(p.includes('you do not choose it') && !p.includes('Invent it.'),
    'והבמאי נאמר לו שהבחירה אינה שלו — "Invent it" איננו');
  check(p.includes(K[0]) && p.includes(K[2]) && p.includes('Prefer the other kinds'),
    'סוגי הרקע של הספרים האחרונים כתובים, עם ההנחיה הרכה להעדיף אחרים');
}
{
  const p = directorRules({});
  check(p.includes('Invent it.') && !p.includes('Pilpel') && !p.includes('you do not choose it'),
    'בלי הגרלה: הפרומפט כפי שהיה — הבמאי ממציא, ואין זכר לשמות שלא הוגרלו');
  check(!p.includes('Recent books of this same child'),
    'ובלי זיכרון אין פסקת הימנעות כלל');
  check(p.includes('AND DECLARE THE KIND') && K.every(k => p.includes(`"${k}"`)),
    'הכרזת הסוג וכל עשרת הסוגים כתובים בפרומפט תמיד — התקרה בתוך הספר אינה תלויה בזיכרון');
}

console.log(`\n${bad === 0 ? `✓ כל ${total} המקרים נכונים` : `✗ ${bad} מקרים שגויים מתוך ${total}`}`);
process.exit(bad === 0 ? 0 : 1);
