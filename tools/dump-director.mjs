#!/usr/bin/env node
// Proof for the art-director gate, in BOTH directions. Owner work order
// 2026-12-08: "measurement blocks on counts only" — so the counts have to be
// shown failing when they should fail and passing when they should pass. A gate
// proved in one direction only is not proved.
//
// Everything here is IMPORTED from director.js and never re-typed. A re-typed
// rule is a different rule, and the test would prove nothing about the code
// that actually runs.
//
// No API call. This file is free and offline.
//
// Usage: node tools/dump-director.mjs

import {
  ANGLES, MIN_BACKGROUND_LIFE, IMAGINATION_MIN, IMAGINATION_MAX,
  parseDirection, measureDirection, applyDirection, sideStorySentence, formatDirection,
} from '../director.js';

const line = '='.repeat(78);
const ANGLE_KEYS = Object.keys(ANGLES);
let bad = 0;

function check(ok, label, detail) {
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'}  ${label}`);
  if (detail) console.log(`     ${detail}`);
}

// ── a story that passes law 4, used as the fixture ─────────────────────────
// Twelve pages, two declared characters plus a companion, Hebrew text, English
// imagePrompts that open with a framing — i.e. exactly what reaches the director
// in production.
const STORY = {
  title: 'נועם והברווזים',
  coverMoment: 'Wide establishing shot of the hero on a wooden bridge over a pond.',
  outfit: 'a green jumper and navy trousers',
  scenePlan: {
    places: [
      { id: 'home', name: 'the kitchen', look: 'a bright kitchen' },
      { id: 'park', name: 'the park', look: 'a green park' },
      { id: 'pond', name: 'the pond', look: 'a pond with a wooden bridge' },
    ],
    cast: [
      { id: 'bear', nameInStory: 'הדובי', look: 'a honey-brown teddy with a red ribbon', companion: true },
      { id: 'mom',  nameInStory: 'אמא',  look: 'a woman with dark curly hair in a cream jumper' },
      { id: 'gadi', nameInStory: 'גדי',  look: 'an older boy in a striped shirt', metInStory: true },
    ],
  },
  pages: Array.from({ length: 12 }, (_, i) => ({
    text: i === 3 ? 'אמא פתחה את הדלת.' : `נועם הלך הלאה. עמוד ${i}.`,
    imagePrompt: `${['Wide establishing shot', 'Full-body shot', 'Medium shot', 'Close-up'][i % 4]}, the hero walking. The hero is wearing a green jumper and navy trousers.`,
    outfit: 'a green jumper and navy trousers',
    hands: 'holding the teddy',
    place: ['home', 'home', 'park', 'park', 'park', 'pond', 'pond', 'pond', 'pond', 'park', 'home', 'home'][i],
    characters: i === 3 ? ['mom'] : [],
  })),
};

// A direction that obeys everything. Built from the real ANGLES list so it can
// never drift out of step with the module.
function goodDirection(over = {}) {
  return parseDirection({
    sideStory: { name: 'Pip', look: 'a small brown sparrow with one white tail feather' },
    pages: Array.from({ length: 12 }, (_, i) => ({
      angle: ANGLE_KEYS[i],
      scene: `The hero does something specific on page ${i}.`,
      hands: 'gripping the handrail',
      // 9 of 12 carry background life, which is above the minimum of 8 and
      // leaves room for the deliberately-still pages the rule allows.
      backgroundLife: i < 9 ? `Two older children kick a ball at the far end, page ${i}.` : '',
      sideStory: `Pip sits on the rail, page ${i}.`,
      imagination: i === 6,
      imaginationDetail: i === 6 ? 'the wooden bridge becomes a ship\'s deck in open sea.' : '',
      characters: i === 3 ? ['mom'] : i < 2 ? ['bear'] : [],
    })),
    ...over,
  });
}

// ── 0. the lists ────────────────────────────────────────────────────────────
console.log(line);
console.log('הרשימות');
console.log(line);
console.log(`זוויות מצלמה: ${ANGLE_KEYS.length} — ל-12 עמודים שכולם חייבים להיות שונים`);
console.log(`מינימום עמודים עם חיים ברקע: ${MIN_BACKGROUND_LIFE} מתוך 12`);
console.log(`עמודי דמיון: ${IMAGINATION_MIN}–${IMAGINATION_MAX}`);
console.log('');
for (const [en, he] of Object.entries(ANGLES)) console.log(`  ${he.padEnd(34)} ${en}`);

// ── 1. must not block ───────────────────────────────────────────────────────
console.log(`\n${line}`);
console.log('לא אמור לחסום');
console.log(line);
{
  const m = measureDirection(STORY, goodDirection());
  check(m.blocking, 'תוכנית שמצייתת לכל הכללים',
    `זוויות ${m.counts.angles} · רקע ${m.counts.backgroundLife} · ציפור ${m.counts.sideStoryPages} · דמיון ${m.counts.imagination}`);
  if (!m.blocking) m.failures.forEach(f => console.log(`       ✗ ${f}`));
}
{
  // Exactly at the floor, not above it. An off-by-one in the comparison would
  // show up here and nowhere else.
  const d = goodDirection();
  d.pages.forEach((p, i) => { p.backgroundLife = i < MIN_BACKGROUND_LIFE ? `life ${i}` : ''; });
  const m = measureDirection(STORY, d);
  check(m.blocking, `בדיוק ${MIN_BACKGROUND_LIFE} עמודים עם חיים ברקע — הרצפה עצמה עוברת`,
    m.failures.join(' | ') || 'ללא כשלים');
}
{
  // The ceiling of the imagination rule, from the other side.
  const d = goodDirection();
  d.pages[9].imagination = true; d.pages[9].imaginationDetail = 'the puddle becomes an ocean.';
  const m = measureDirection(STORY, d);
  check(m.blocking, `${IMAGINATION_MAX} עמודי דמיון — התקרה עצמה עוברת`, m.failures.join(' | ') || 'ללא כשלים');
}
{
  // A character legitimately on all twelve pages BECAUSE the words put her
  // there. The rule is about habit, not about presence.
  const story = { ...STORY, pages: STORY.pages.map(p => ({ ...p, text: 'אמא הלכה איתו.' })) };
  const d = goodDirection();
  d.pages.forEach(p => { p.characters = ['mom']; });
  const m = measureDirection(story, d);
  check(m.blocking, 'אמא בכל 12 העמודים — אבל היא גם בטקסט של כל 12', m.failures.join(' | ') || 'ללא כשלים');
}

// ── 2. must block ───────────────────────────────────────────────────────────
console.log(`\n${line}`);
console.log('כן אמור לחסום');
console.log(line);
const MUST_BLOCK = [
  ['אותה זווית בשני עמודים', (d) => { d.pages[5].angle = d.pages[2].angle; }],
  ['זווית שאינה ברשימה', (d) => { d.pages[4].angle = 'from a drone at sunset'; }],
  ['עמוד בלי זווית', (d) => { d.pages[7].angle = ''; }],
  [`${MIN_BACKGROUND_LIFE - 1} עמודים עם חיים ברקע — אחד מתחת לרצפה`,
    (d) => { d.pages.forEach((p, i) => { p.backgroundLife = i < MIN_BACKGROUND_LIFE - 1 ? `life ${i}` : ''; }); }],
  ['אין דמות סיפור-משנה', (d) => { d.sideStory = { name: '', look: '' }; }],
  ['לדמות סיפור-המשנה אין מראה קבוע', (d) => { d.sideStory.look = ''; }],
  ['הציפור חסרה בעמוד אחד', (d) => { d.pages[8].sideStory = ''; }],
  ['אפס עמודי דמיון', (d) => { d.pages[6].imagination = false; }],
  ['שלושה עמודי דמיון', (d) => { d.pages[1].imagination = true; d.pages[1].imaginationDetail = 'x'; d.pages[9].imagination = true; d.pages[9].imaginationDetail = 'y'; }],
  ['עמוד דמיון בלי תיאור', (d) => { d.pages[6].imaginationDetail = ''; }],
  ['עמוד בלי סצנה מחודשת', (d) => { d.pages[0].scene = ''; }],
  ['עברית בשדה שהמאייר קורא', (d) => { d.pages[2].scene = 'הילד עומד על הגשר'; }],
  ['דמות שאינה ברשימת הדמויות', (d) => { d.pages[5].characters = ['grandma']; }],
  ['הדובי בכל 12 העמודים, והטקסט מזכיר אותו באפס', (d) => { d.pages.forEach(p => { p.characters = ['bear']; }); }],
];
for (const [label, mutate] of MUST_BLOCK) {
  const d = goodDirection();
  mutate(d);
  const m = measureDirection(STORY, d);
  check(!m.blocking, label, m.failures.join(' | ') || 'שום כשל לא דווח — הבדיקה התעוורה');
}
{
  // The empty direction. Not a cosmetic case: this is what a model returning
  // nothing looks like, and it must fail loudly rather than pass vacuously.
  const m = measureDirection(STORY, parseDirection({}));
  check(!m.blocking, 'הבמאי החזיר כלום', `${m.failures.length} כשלים — ${m.failures.slice(0, 3).join(' | ')}`);
}

// ── 3. what the code enforces instead of trusting ──────────────────────────
console.log(`\n${line}`);
console.log('מה הקוד אוכף בעצמו — לא נשען על הצהרה של המודל');
console.log(line);
{
  // The director drops mum from page 3, where her name is written in the text.
  // Law 4 blocks exactly this failure coming from the writer; the director does
  // not get a pass on it, and the restoration happens in code.
  const d = goodDirection();
  d.pages[3].characters = [];
  const { story: out, restored } = applyDirection(STORY, d, { childName: 'נועם' });
  check(out.pages[3].characters.includes('mom') && restored.length === 1,
    'דמות שהוסרה מהעמוד אך שמה כתוב בטקסט — מוחזרת בקוד',
    `הוחזר: ${restored.join(', ') || 'כלום'} · עמ\' 3 → ${out.pages[3].characters.join(', ')}`);
}
{
  // The writer's framing survives the director untouched. The director is never
  // given the chance to change how far away the camera is — only where it is.
  const d = goodDirection();
  const { story: out } = applyDirection(STORY, d, { childName: 'נועם' });
  const kept = out.pages.every((p, i) => {
    const want = ['Wide establishing shot', 'Full-body shot', 'Medium shot', 'Close-up'][i % 4];
    return p.imagePrompt.toLowerCase().startsWith(want.toLowerCase());
  });
  check(kept, 'המסגור של הכותב נשמר בתחילת כל פרומפט — הבמאי לא נוגע במרחק המצלמה');
  const angled = out.pages.every((p, i) => p.imagePrompt.includes(ANGLE_KEYS[i]));
  check(angled, 'הזווית מודבקת על ידי הקוד — אין חוזה מחרוזת שהמודל יכול לפספס');
  console.log(`     דוגמה, עמ' 6: ${out.pages[6].imagePrompt}`);
}
{
  // The side-story look is spliced once by code, exactly like law 4's cast look,
  // and it is wrapped in law 1's protection so the appearance stripper cannot
  // delete a sparrow's feathers thinking they belong to the child.
  const open = '<<<KEEP>>>';
  const s = sideStorySentence(goodDirection(), (x) => `${open}${x}${open}`);
  check(s.includes('white tail feather') && s.startsWith(open) && s.endsWith(open) && s.includes('never has the hero\'s face'),
    'מראה הציפור מודבק פעם אחת, מוגן מפני מסנן חוק 1.3, ועם "לעולם לא פני הגיבור"');
  console.log(`     ${s.trim()}`);
}
{
  // Measured on the first live run: the model returned "Settling teddy beside
  // the picture" on all twelve pages, and the splice produced "The hero's hands
  // are Settling teddy...". The prompt now asks for lowercase AND the code
  // lowers it, because an instruction that is only asked for is one that will
  // eventually not be followed.
  const d = goodDirection();
  d.pages[0].hands = 'Settling teddy beside the picture';
  d.pages[1].hands = 'gripping the rail';
  d.pages[2].hands = "Pip's wing cupped in one palm";
  const { story: out } = applyDirection(STORY, d, { childName: 'נועם' });
  check(out.pages[0].hands === 'settling teddy beside the picture'
     && out.pages[1].hands === 'gripping the rail'
     && out.pages[2].hands === "Pip's wing cupped in one palm",
    'ביטוי הידיים יורד לאות קטנה — רק כשהמילה הראשונה היא פועל -ing, ולא שם',
    `"${out.pages[0].hands}" | "${out.pages[1].hands}" | "${out.pages[2].hands}"`);
}
{
  // A direction that failed measurement must be droppable with no trace. The
  // original story object is never mutated, so the caller can simply ship the
  // writer's own prompts.
  const before = JSON.stringify(STORY);
  applyDirection(STORY, goodDirection(), { childName: 'נועם' });
  check(JSON.stringify(STORY) === before, 'applyDirection לא משנה את הסיפור המקורי — תוכנית שנכשלה פשוט נזרקת');
}
{
  // The outfit and hands splice still happens, through the caller's own
  // compose() — the director does not reimplement it.
  const d = goodDirection();
  const compose = (scene, outfit, hands) => `${scene} [outfit=${outfit}] [hands=${hands}]`;
  const { story: out } = applyDirection(STORY, d, { compose, childName: 'נועם' });
  check(out.pages[0].imagePrompt.includes('[outfit=a green jumper and navy trousers]')
     && out.pages[0].imagePrompt.includes('[hands=gripping the handrail]'),
    'התלבושת והידיים עדיין מודבקות על ידי הקורא, ולא משוכפלות כאן');
}

// ── 4. what it misses — stated out loud ────────────────────────────────────
console.log(`\n${line}`);
console.log('מה הבדיקה מפספסת — לא נחסם, הולך לעין');
console.log(line);
{
  const d = goodDirection();
  d.pages.forEach((p, i) => { p.backgroundLife = i < 9 ? 'Some people in the background.' : ''; });
  const m = measureDirection(STORY, d);
  console.log(`${m.blocking ? '(עובר)' : '(נחסם)'}  "Some people in the background" בתשעה עמודים`);
  console.log('     הספירה נכונה, והתוכן ריק. "אנשים ברקע" הוא בדיוק מה שההוראה אוסרת,');
  console.log('     ואין דרך למדוד "ספציפי". זה הולך לעין, וזאת הסיבה שהתוכנית מוצגת.');
}
{
  const d = goodDirection();
  d.pages.forEach((p, i) => { p.scene = `The hero stands in the middle of the frame. Page ${i}.`; });
  const m = measureDirection(STORY, d);
  console.log(`${m.blocking ? '(עובר)' : '(נחסם)'}  12 סצנות "הילד עומד במרכז הפריים"`);
  console.log('     12 זוויות שונות על 12 סצנות זהות עוברות את כל הספירות. התלונה');
  console.log('     המקורית היתה בדיוק הזאת, והספירה לבדה לא היתה תופסת אותה.');
}
{
  const d = goodDirection();
  d.pages[6].imaginationDetail = 'it becomes magical.';
  const m = measureDirection(STORY, d);
  console.log(`${m.blocking ? '(עובר)' : '(נחסם)'}  עמוד דמיון שכל תוכנו "it becomes magical"`);
  console.log('     השדה מלא, ולכן הספירה מרוצה. האם הרעיון טוב — לא נמדד.');
}

// ── the plan, rendered ─────────────────────────────────────────────────────
console.log(`\n${line}`);
console.log('הדוח כפי שהוא ייראה (שלושת העמודים הראשונים)');
console.log(line);
{
  const d = goodDirection();
  const printed = formatDirection(STORY, d, measureDirection(STORY, d)).split('\n');
  console.log(printed.slice(0, 28).join('\n'));
  console.log('   ...');
}

const TOTAL = 4 + MUST_BLOCK.length + 1 + 6;
console.log(`\n${bad === 0 ? `✓ כל ${TOTAL} המקרים נכונים` : `✗ ${bad} מקרים שגויים מתוך ${TOTAL}`}`);
process.exit(bad === 0 ? 0 : 1);
