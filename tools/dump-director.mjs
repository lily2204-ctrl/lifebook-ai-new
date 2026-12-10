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
  ANGLES, MIN_BACKGROUND_LIFE, MIN_LARGE_BACKGROUND_LIFE, TOO_SMALL,
  IMAGINATION_MIN, IMAGINATION_MAX, resolutionFloor,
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
    // A duckling and not the sparrow this fixture used before the owner's
    // 2026-12-08 size ruling: big enough to find on a printed page, something it
    // wants, and an ending on a declared page in the back half of the book.
    sideStory: {
      name: 'Pip',
      nameHe: 'פיפ',
      look: 'a pale yellow duckling with one grey feather on its head',
      wants: 'to find its mother',
      resolvedOnPage: 8,
      ending: 'the duckling slips under the bridge and reaches the mother duck waiting there.',
    },
    placeNamesHe: { home: 'המטבח', park: 'הפארק', pond: 'הבריכה' },
    pages: Array.from({ length: 12 }, (_, i) => ({
      angle: ANGLE_KEYS[i],
      scene: `The hero does something specific on page ${i}.`,
      hands: 'gripping the handrail',
      // 9 of 12 carry background life, which is above the minimum of 8 and
      // leaves room for the deliberately-still pages the rule allows. 7 of those
      // are at a size that is seen, which is above the floor of 6.
      backgroundLife: i < 9 ? `Two older children kick a ball at the far end, page ${i}.` : '',
      backgroundLifeScale: i < 9 ? (i < 7 ? 'large' : 'small') : '',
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
console.log(`  מהם בגודל שרואים (אנשים, כלב, רוכב): ${MIN_LARGE_BACKGROUND_LIFE} מתוך 12`);
console.log(`עמודי דמיון: ${IMAGINATION_MIN}–${IMAGINATION_MAX}`);
console.log(`סיפור-המשנה נסגר לא לפני עמ' ${resolutionFloor(12)}`);
console.log(`יצורים שקטנים מדי להדפסה: ${String(TOO_SMALL).replace(/^\/\\b\(|\)\\b\/i$/g, '').replace(/\|/g, ', ')}`);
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
  // Exactly at the large-background floor. Three pages keep a small detail, so
  // the total-life count stays above its own floor and only the scale is at the
  // edge — otherwise this case would be testing two floors at once.
  const d = goodDirection();
  d.pages.forEach((p, i) => {
    p.backgroundLife = i < 9 ? `life ${i}` : '';
    p.backgroundLifeScale = i < 9 ? (i < MIN_LARGE_BACKGROUND_LIFE ? 'large' : 'small') : '';
  });
  const m = measureDirection(STORY, d);
  check(m.blocking, `בדיוק ${MIN_LARGE_BACKGROUND_LIFE} עמודים בגודל שרואים — הרצפה עצמה עוברת`,
    m.failures.join(' | ') || 'ללא כשלים');
}
{
  // The earliest legal ending for the side story, on the floor itself.
  const d = goodDirection();
  d.sideStory.resolvedOnPage = resolutionFloor(12);
  const m = measureDirection(STORY, d);
  check(m.blocking, `סיפור-המשנה נסגר בעמ' ${resolutionFloor(12)} — העמוד המוקדם ביותר שמותר`,
    m.failures.join(' | ') || 'ללא כשלים');
}
{
  // A small detail is allowed, and still allowed, as long as it is DECLARED
  // small. The ruling removed its right to be counted, not its right to exist.
  const d = goodDirection();
  d.pages[8].backgroundLife = 'A snail inches across a fallen leaf at the base of the fence.';
  d.pages[8].backgroundLifeScale = 'small';
  const m = measureDirection(STORY, d);
  check(m.blocking, 'חילזון שהוכרז "פרט קטן" — מותר, פשוט לא נספר', m.failures.join(' | ') || 'ללא כשלים');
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
  [`${MIN_LARGE_BACKGROUND_LIFE - 1} עמודים בגודל שרואים — אחד מתחת לרצפה`,
    (d) => { d.pages.forEach((p, i) => { if (p.backgroundLife) p.backgroundLifeScale = i < MIN_LARGE_BACKGROUND_LIFE - 1 ? 'large' : 'small'; }); }],
  ['חיים ברקע בלי הכרזת גודל', (d) => { d.pages[2].backgroundLifeScale = ''; }],
  ['הוכרז "גדול" ומדובר בחילזון — הכרזה שסותרת את עצמה',
    (d) => { d.pages[2].backgroundLife = 'A snail inches across a fallen leaf.'; d.pages[2].backgroundLifeScale = 'large'; }],
  ['אין דמות סיפור-משנה', (d) => { d.sideStory = { name: '', nameHe: '', look: '', wants: '', ending: '', resolvedOnPage: null }; }],
  ['לדמות סיפור-המשנה אין מראה קבוע', (d) => { d.sideStory.look = ''; }],
  ['דמות סיפור-המשנה היא פרת משה רבנו — קטנה מדי',
    (d) => { d.sideStory.look = 'a tiny scarlet ladybird with three black spots on each wing case'; }],
  ['דמות סיפור-המשנה היא שפירית — גם זה קטן מדי',
    (d) => { d.sideStory.name = 'Dragonfly'; d.sideStory.look = 'a blue-green creature with four glass wings'; }],
  ['לדמות סיפור-המשנה אין שם בעברית', (d) => { d.sideStory.nameHe = ''; }],
  ['לדמות סיפור-המשנה אין דבר שהיא רוצה', (d) => { d.sideStory.wants = ''; }],
  ['לסיפור-המשנה אין סוף', (d) => { d.sideStory.ending = ''; }],
  ['לא הוכרז באיזה עמוד סיפור-המשנה נסגר', (d) => { d.sideStory.resolvedOnPage = null; }],
  [`סיפור-המשנה נסגר בעמ' ${resolutionFloor(12) - 1} — מוקדם מדי`,
    (d) => { d.sideStory.resolvedOnPage = resolutionFloor(12) - 1; }],
  ['עמוד סיום שאינו עמוד בספר', (d) => { d.sideStory.resolvedOnPage = 12; }],
  ['השם העברי של דמות סיפור-המשנה מופיע בטקסט — היא אמורה להיות רק בתמונות',
    (d) => { d.sideStory.nameHe = 'נועם'; }],
  ['מקום בלי שם בעברית', (d) => { delete d.placeNamesHe.pond; }],
  ['עברית בסוף של סיפור-המשנה — שדה שהמאייר קורא',
    (d) => { d.sideStory.ending = 'הברווזון מוצא את אמא שלו'; }],
  ['סיפור-המשנה חסר בעמוד אחד', (d) => { d.pages[8].sideStory = ''; }],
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
  check(s.includes('grey feather') && s.startsWith(open) && s.endsWith(open)
     && s.includes('never has the hero\'s face') && /large enough/i.test(s) && !/\bsmall creature\b/i.test(s),
    'מראה הדמות מודבק פעם אחת, מוגן מפני מסנן חוק 1.3, עם "גדול מספיק להימצא" ובלי המילה "small"');
  console.log(`     ${s.trim()}`);
}
{
  // The ending is spliced onto its own page and nowhere else. The director
  // declares which page; the code is what tells the illustrator that this is
  // where the little story closes.
  const d = goodDirection();
  const { story: out } = applyDirection(STORY, d, { childName: 'נועם' });
  const on = /own small story is resolved/i;
  check(on.test(out.pages[8].imagePrompt) && !out.pages.some((p, i) => i !== 8 && on.test(p.imagePrompt)),
    'סוף סיפור-המשנה מודבק רק בעמוד שהוכרז, ולא בשאר',
    `עמ' 8 בלבד · ${out.pages[8].imagePrompt.slice(-150)}`);
}
{
  // Owner ruling 2026-12-08, item 3: the plan is read in Hebrew. The place
  // labels and the creature's name must come out Hebrew — including inside the
  // English prose, where the name is swapped. The prose itself stays English on
  // purpose: it is what the illustrator is sent.
  const d = goodDirection();
  const printed = formatDirection(STORY, d, measureDirection(STORY, d));
  check(printed.includes('הבריכה') && printed.includes('פיפ')
     && !/\bthe pond\b/.test(printed) && !/\bPip\b/.test(printed),
    'בתוכנית שהבעלים קוראת: שמות המקומות ושם הדמות בעברית בלבד',
    'אין "Pip" ואין "the pond" בשום שורה');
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
  // The price of measuring scale by declaration. It is the honest blind spot of
  // the 2026-12-08 fix, and it is printed rather than left to be discovered.
  const d = goodDirection();
  d.pages.forEach((p) => { if (p.backgroundLife) { p.backgroundLife = 'A small bird sits far away on a wire.'; p.backgroundLifeScale = 'large'; } });
  const m = measureDirection(STORY, d);
  console.log(`${m.blocking ? '(עובר)' : '(נחסם)'}  ציפור רחוקה על חוט, שהוכרזה "גודל שרואים"`);
  console.log('     הגודל הוא הכרזה של הבמאי. הקוד תופס רק סתירה גלויה — "גדול" על');
  console.log('     חילזון או חרק מופיע ברשימה. "ציפור קטנה רחוקה" עוברת, והיא לא תיראה');
  console.log('     בהדפסה. את זה רק הגיליון יגלה.');
}
{
  const d = goodDirection();
  d.sideStory.ending = 'the duckling is still looking.';
  const m = measureDirection(STORY, d);
  console.log(`${m.blocking ? '(עובר)' : '(נחסם)'}  "סוף" שבו שום דבר לא נסגר`);
  console.log('     השדה מלא ולכן הספירה מרוצה. האם זה סוף — לא נמדד.');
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

const TOTAL = 7 + MUST_BLOCK.length + 1 + 8;
console.log(`\n${bad === 0 ? `✓ כל ${TOTAL} המקרים נכונים` : `✗ ${bad} מקרים שגויים מתוך ${TOTAL}`}`);
process.exit(bad === 0 ? 0 : 1);
