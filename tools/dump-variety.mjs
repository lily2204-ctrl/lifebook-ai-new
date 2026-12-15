#!/usr/bin/env node
// Proof for the skeleton draw (variety.js) — owner ruling 2026-12-08, "not a
// judgement rule but a draw in code".
//
// Everything here is IMPORTED from variety.js, never re-typed. A re-typed list
// is a different list and the test would prove nothing about the code that
// actually runs.
//
// Proved in BOTH directions, because a gate proved one way is not proved:
//   1. the draw does NOT repeat what the memory already holds — and when the
//      memory is exhausted it falls back and SAYS it fell back;
//   2. the customer's own request makes exactly ONE field stand down, and the
//      other fields are still dealt;
//   3. requirement 16 text appears for a 3-year-old and not for a 6-year-old;
//   4. the measurement reports "miss" when the writer ignored the draw, and
//      "echo-only" when it echoed it — i.e. it CAN fail. A check that cannot
//      fail is not a check, and this one nearly could not: the draw is stored
//      flat with the echo in a sub-key, so reading the wrong key compares the
//      draw with itself and passes for ever. Case 4c pins that.
//
// Costs nothing — no model is called.
// Usage: node tools/dump-variety.mjs

import {
  OPENING_PLACES, OBSTACLES, TWISTS, TITLE_ANGLES, SIDE_NAMES,
  drawVariety, varietyRules, parseVarietyEcho, measureVariety, formatVariety,
} from '../variety.js';

let bad = 0;
const line = '='.repeat(78);
const fail = (msg) => { bad++; console.log(`✗ ${msg}`); };
const pass = (msg) => console.log(`✓ ${msg}`);

// A replayable rand. A draw that cannot be replayed cannot be proved, which is
// why `rand` is a parameter of drawVariety at all.
const seq = (...vals) => { let i = 0; return () => vals[i++ % vals.length]; };

console.log(line);
console.log('הרשימות — כמה אפשרויות יש בכל שדה');
console.log(line);
console.log(`מקומות פתיחה: ${OPENING_PLACES.length}  ·  מכשולים: ${OBSTACLES.length}  ·  תפניות: ${TWISTS.length}  ·  זוויות כותרת: ${TITLE_ANGLES.length}`);
console.log(`שמות דמות נפגשת: ${SIDE_NAMES.f.length} בנות + ${SIDE_NAMES.m.length} בנים`);
console.log(`צירופים אפשריים לשלד (בלי השם): ${OPENING_PLACES.length * OBSTACLES.length * TWISTS.length * TITLE_ANGLES.length}`);
console.log('הסיכוי לקבל פעמיים את אותו שלד אינו אפס — ולכן יש גם זיכרון, ולא רק הגרלה.');

// ── 1. the memory ───────────────────────────────────────────────────────────
console.log(`\n${line}`);
console.log('1. הזיכרון — מה שהוגרל לספרים הקודמים לא יוגרל שוב');
console.log(line);

// rand() === 0 always picks the FIRST entry of whatever pool is left. That is
// the harshest possible test of the memory: without exclusion every draw here
// would come back "kitchen", which is exactly the 5/5 failure being fixed.
const always0 = () => 0;
const memory = [];
for (let book = 1; book <= 5; book++) {
  const d = drawVariety({ storyIdea: '', recent: [...memory], rand: always0 });
  memory.unshift(d);
  console.log(`  ספר ${book}: פתיחה=${d.openingPlace} · מכשול=${d.obstacle} · תפנית=${d.twist} · זווית כותרת=${d.titleAngle} · דמות=${d.metName}`);
}
for (const field of ['openingPlace', 'obstacle', 'twist', 'titleAngle', 'metName']) {
  const vals = memory.map(d => d[field]);
  const uniq = new Set(vals);
  if (uniq.size === vals.length) pass(`${field}: 5 ספרים, 5 ערכים שונים — ${vals.join(', ')}`);
  else fail(`${field}: חזר על עצמו — ${vals.join(', ')}`);
}
console.log('  (ההגרלה כאן מוטה בכוונה לבחור תמיד את הראשון שנותר. בלי הזיכרון');
console.log('   כל חמשת הספרים היו נפתחים במטבח — בדיוק הכשל שנמדד 5/5.)');

// ── 1b. an exhausted pool must say so, not freeze ───────────────────────────
console.log(`\n${line}`);
console.log('1ב. בריכה שנגמרה — חוזרת לרשימה המלאה ולא קופאת');
console.log(line);
{
  // Every obstacle already used. There is nothing left to exclude, so the draw
  // must reopen the full list rather than return undefined.
  const allUsed = OBSTACLES.map(o => ({ obstacle: o.id }));
  const d = drawVariety({ storyIdea: '', recent: allUsed, rand: always0 });
  if (d.obstacle && OBSTACLES.some(o => o.id === d.obstacle)) {
    pass(`כל ${OBSTACLES.length} המכשולים נוצלו — ההגרלה חזרה לרשימה המלאה והחזירה "${d.obstacle}"`);
  } else {
    fail(`בריכה שנגמרה החזירה "${d.obstacle}" — לא ערך חוקי`);
  }
  // Same for the names, where the pool is per gender.
  const allNames = SIDE_NAMES.f.concat(SIDE_NAMES.m).map(n => ({ metName: n }));
  const dn = drawVariety({ storyIdea: '', recent: allNames, rand: always0 });
  const pool = SIDE_NAMES[dn.metGender] || [];
  if (dn.metName && pool.includes(dn.metName)) pass(`כל השמות נוצלו — ההגרלה החזירה "${dn.metName}" מתוך הרשימה המאושרת`);
  else fail(`שמות שנגמרו החזירו "${dn.metName}"`);
}

// ── 1ג. the title angle's HARD ban — owner ruling 2026-12-15 ─────────────────
// Every other field falls back to the FULL list when memory eats the pool. The
// title angle may not: even then, the previous book's angle is excluded. Tested
// at the harshest point — pool exhausted AND rand biased to pick first — and in
// both storage formats, because old books stored the field as "titlePattern".
console.log(`\n${line}`);
console.log('1ג. זווית הכותרת — איסור קשיח: לא אותה זווית פעמיים ברצף, גם כשהמאגר מוצה');
console.log(line);
{
  // All six angles used; the NEWEST book used the first entry. always0 would
  // pick that first entry again if the fallback were the full list.
  const allAngles = TITLE_ANGLES.map(a => ({ titleAngle: a.id }));
  const d = drawVariety({ storyIdea: '', recent: allAngles, rand: always0 });
  const last = allAngles[0].titleAngle;
  if (d.titleAngle && d.titleAngle !== last && TITLE_ANGLES.some(a => a.id === d.titleAngle)) {
    pass(`המאגר מוצה (כל ${TITLE_ANGLES.length} הזוויות בזיכרון) — הוגרל "${d.titleAngle}", לא "${last}" של הספר הקודם`);
  } else {
    fail(`המאגר מוצה והוגרל "${d.titleAngle}" — הספר הקודם קיבל "${last}"`);
  }
  // The same ban must hold against an OLD record, stored before the rename.
  const oldFormat = [{ titlePattern: 'name-verb' },
    ...TITLE_ANGLES.filter(a => a.id !== 'name-verb').map(a => ({ titleAngle: a.id }))];
  const d2 = drawVariety({ storyIdea: '', recent: oldFormat, rand: always0 });
  if (d2.titleAngle && d2.titleAngle !== 'name-verb') {
    pass(`רשומה ישנה (titlePattern="name-verb") עדיין נספרת לאיסור — הוגרל "${d2.titleAngle}"`);
  } else {
    fail(`רשומה ישנה לא כובדה — הוגרל "${d2.titleAngle}" אחרי ספר שקיבל name-verb`);
  }
  // And the other direction: with NO memory at all, every angle is reachable.
  const reachable = new Set();
  for (let i = 0; i < TITLE_ANGLES.length; i++) {
    const r = drawVariety({ storyIdea: '', recent: [], rand: seq(i / TITLE_ANGLES.length) });
    reachable.add(r.titleAngle);
  }
  if (reachable.size === TITLE_ANGLES.length) pass(`בלי זיכרון כל ${TITLE_ANGLES.length} הזוויות נגישות — האיסור לא מצמית אף זווית לעד`);
  else fail(`בלי זיכרון הושגו רק ${reachable.size} זוויות מתוך ${TITLE_ANGLES.length}`);
}

// ── 2. the customer wins her own field, and only it ─────────────────────────
console.log(`\n${line}`);
console.log('2. בקשת הלקוחה גוברת — רק על השדה שהיא קובעת');
console.log(line);
for (const [idea, expectDown, why] of [
  ['נועם אוהב את הים ובונה ארמונות חול', ['openingPlace'],
   'הלקוחה קבעה מקום — רק מקום הפתיחה יורד'],
  ['מיה בונה ארמון בחוף עם אחותה הקטנה', ['openingPlace', 'metName'],
   'מקום ("חוף") ודמות ("אחות") — שניהם ירדו, ושלושת השאר עוד מוגרלים'],
  ['נועם פוגש ילדה בשם שירה', ['metName'],
   'הלקוחה קבעה דמות — רק השם יורד, המקום עוד מוגרל'],
  ['סיפור על אומץ', [],
   'אין שום שדה שהבקשה קובעת — השלד כולו מוגרל'],
]) {
  const d = drawVariety({ storyIdea: idea, recent: [], rand: seq(0.1, 0.3, 0.7, 0.5, 0.2, 0.9) });
  const down = Object.keys(d.standDown).sort();
  const want = [...expectDown].sort();
  const ok = JSON.stringify(down) === JSON.stringify(want);
  // The fields that are NOT hers must still carry a value — that is the whole
  // point of her second ruling. "Any request cancels the draw" would put us
  // back where we started.
  const stillDealt = ['obstacle', 'twist', 'titleAngle'].every(f => !!d[f]);
  if (ok && stillDealt) pass(`"${idea}"`); else fail(`"${idea}" — ירדו [${down.join(', ')}], ציפינו [${want.join(', ')}]${stillDealt ? '' : ' · ושדות שאינם שלה לא הוגרלו'}`);
  console.log(`     ${why}`);
  console.log(`     ירדו: ${down.length ? down.map(f => `${f} (${d.standDown[f]})`).join(' | ') : 'שום שדה'}`);
  console.log(`     עוד הוגרל: מכשול=${d.obstacle} · תפנית=${d.twist} · זווית כותרת=${d.titleAngle}${d.openingPlace ? ` · פתיחה=${d.openingPlace}` : ''}${d.metName ? ` · דמות=${d.metName}` : ''}`);
}
console.log('  שימו לב לכיוון הבטוח: זיהוי המילים משמש רק כדי להוריד הגרלה,');
console.log('  לעולם לא כדי להפוך את מילות הלקוחה למקום שהקוד בחר בעצמו.');

// ── 3. requirement 16 beats the draw ───────────────────────────────────────
console.log(`\n${line}`);
console.log('3. כלל 16 (ביטחון) מנצח את ההגרלה — ובגיל 6 לא מופיע בכלל');
console.log(line);
{
  const scary = { openingPlace: 'beach', obstacle: 'scary', twist: 'helper', titleAngle: 'question', metName: 'שירה', metGender: 'f', standDown: {} };
  const at3 = varietyRules(scary, { childAge: 3 });
  const at6 = varietyRules(scary, { childAge: 6 });
  if (at3.includes('Requirement 16')) pass('גיל 3 — הטקסט אומר במפורש שכלל 16 גובר, ושיש לדווח על נטישת המכשול');
  else fail('גיל 3 — טקסט כלל 16 חסר');
  if (!at6.includes('Requirement 16')) pass('גיל 6 — אין שורת כלל 16, כי אין התנגשות');
  else fail('גיל 6 — טקסט כלל 16 הופיע ללא צורך');
  console.log('\n  --- הכלל כפי שהכותב מקבל אותו בגיל 3 ---');
  console.log(at3.split('\n').map(l => `  ${l}`).join('\n'));
  const careful = OBSTACLES.filter(o => o.careUnder5).map(o => `"${o.he}"`).join(', ');
  console.log(`\n  המכשולים המסומנים נשארים ברשימה: ${careful} — לגיל 5 הם מכשולים טובים.`);
  console.log('  בגיל 3 כלל 16 פשוט מנצח, והכותב מתבקש להצהיר על הנטישה ולא להסתיר אותה.');
}

// ── 3b. a field that stood down is simply absent from the prompt ────────────
console.log(`\n${line}`);
console.log('3ב. שדה שירד — פשוט לא מופיע בהוראה, ולא "הלקוחה בחרה בשבילך"');
console.log(line);
{
  const d = drawVariety({ storyIdea: 'נועם אוהב את הים', recent: [], rand: seq(0.4, 0.2, 0.6, 0.8) });
  const text = varietyRules(d, { childAge: 5 });
  const mentionsOpening = /The story OPENS in/.test(text);
  if (!mentionsOpening) pass('מקום הפתיחה ירד — ואין בהוראה שום שורת פתיחה');
  else fail('מקום הפתיחה ירד אבל ההוראה עדיין מכתיבה פתיחה');
  if (!/standDown|הלקוחה/.test(text)) pass('ההוראה לא מסבירה לכותב את בקשת הלקוחה בחזרה');
  else fail('ההוראה מחזירה לכותב את בקשת הלקוחה');
  // And the complete stand-down: nothing drawn at all means no rule block.
  const empty = varietyRules(null, { childAge: 5 });
  if (empty === '') pass('ספר תבנית (אין הגרלה) — ההוראה ריקה לגמרי, ולא בלוק כלל ריק');
  else fail('ללא הגרלה ההוראה אינה ריקה');
}

// ── 4. the measurement can fail ────────────────────────────────────────────
console.log(`\n${line}`);
console.log('4. המדידה — חייבת להיות מסוגלת להיכשל');
console.log(line);
const draw = {
  openingPlace: 'library', obstacle: 'toohigh', twist: 'thirdtry',
  titleAngle: 'quote', metName: 'שירה', metGender: 'f', standDown: {},
};
// The stored shape: the draw FLAT, with the writer's echo in a sub-key. This is
// exactly what server.js writes into generated_book.varietyDraw.
const stored = (echo) => ({ ...draw, echo: parseVarietyEcho({ varietyDraw: echo }) });

const obeyed = {
  scenePlan: {
    places: [{ id: 'lib', name: 'the library', look: 'tall shelves' }],
    cast: [{ id: 'shira', nameInStory: 'שירה', role: 'friend' }],
  },
  pages: [{ place: 'lib' }],
  varietyDraw: stored({ openingPlace: 'library', obstacle: 'toohigh', twist: 'thirdtry', titleAngle: 'quote', metName: 'שירה', dropped: [] }),
};
const ignored = {
  scenePlan: {
    places: [{ id: 'kit', name: 'the kitchen', look: 'morning light' }],
    cast: [{ id: 'mum', nameInStory: 'אמא', role: 'mother' }],
  },
  pages: [{ place: 'kit' }],
  varietyDraw: stored({ openingPlace: 'kitchen', obstacle: 'stuck', twist: 'substitute', titleAngle: 'twist', metName: 'מאיה', dropped: [] }),
};
const silent = { ...ignored, varietyDraw: stored(undefined) };
const droppedOne = {
  ...obeyed,
  varietyDraw: stored({ openingPlace: 'library', obstacle: 'toohigh', twist: 'thirdtry', titleAngle: 'quote', metName: 'שירה', dropped: ['toohigh'] }),
};

for (const [label, story, wantVerdicts] of [
  ['4א. הכותב ציית — מקום ושם נמדדים בטקסט, השאר בהד', obeyed,
   { openingPlace: 'ok', metName: 'ok', obstacle: 'echo-only', twist: 'echo-only', titleAngle: 'echo-only' }],
  ['4ב. הכותב התעלם — כל חמשת השדות נכשלים', ignored,
   { openingPlace: 'miss', metName: 'miss', obstacle: 'miss', twist: 'miss', titleAngle: 'miss' }],
  ['4ג. אין הד בכלל — חייב להיראות ככשל, לא כהצלחה', silent,
   { openingPlace: 'miss', metName: 'miss', obstacle: 'miss', twist: 'miss', titleAngle: 'miss' }],
  ['4ד. נטישה מוצהרת — לא כשל ולא הצלחה, קטגוריה בפני עצמה', droppedOne,
   { openingPlace: 'ok', metName: 'ok', obstacle: 'dropped', twist: 'echo-only', titleAngle: 'echo-only' }],
]) {
  const m = measureVariety(story, draw);
  const got = Object.fromEntries(m.rows.map(r => [r.field, r.verdict]));
  const ok = Object.entries(wantVerdicts).every(([f, v]) => got[f] === v);
  if (ok) pass(label); else fail(`${label} — התקבל ${JSON.stringify(got)}, ציפינו ${JSON.stringify(wantVerdicts)}`);
  console.log(formatVariety(m).split('\n').map(l => `     ${l}`).join('\n'));
}
console.log('  4ג הוא המקרה שכמעט לא עבד: ההגרלה נשמרת שטוחה וההד בתוך תת-מפתח,');
console.log('  ולכן קריאה של המפתח הלא נכון משווה את ההגרלה לעצמה ועוברת לנצח.');

// ── 4e. a stood-down field is reported as "—", never as a pass ─────────────
console.log(`\n${line}`);
console.log('4ה. שדה שירד מראש — מסומן "—" ולא נספר כהצלחה');
console.log(line);
{
  const d = { ...draw, openingPlace: null, metName: null,
    standDown: { openingPlace: 'הלקוחה קבעה מקום', metName: 'הלקוחה קבעה דמות' } };
  const m = measureVariety(ignored, d);
  const got = Object.fromEntries(m.rows.map(r => [r.field, r.verdict]));
  const ok = got.openingPlace === 'stood-down' && got.metName === 'stood-down';
  if (ok) pass('מקום ושם מסומנים "ההגרלה ירדה מראש", ולא "✓"');
  else fail(`התקבל ${JSON.stringify(got)}`);
  console.log(formatVariety(m).split('\n').map(l => `     ${l}`).join('\n'));
  // And "did not run at all" must look different from "passed".
  const none = measureVariety(ignored, null);
  if (none.ran === false) pass(`ספר בלי הגרלה: ran=false · סיבה="${none.why}" — "לא רצה" נראה שונה מ"עבר"`);
  else fail('ספר בלי הגרלה דווח כאילו נמדד');
  console.log(`     ${formatVariety(none)}`);
}

// ── what it misses, said out loud ──────────────────────────────────────────
console.log(`\n${line}`);
console.log('מה ההגרלה והמדידה מפספסות — נאמר בקול ולא מושאר לגלות');
console.log(line);
console.log('  1. שלושה מתוך חמישה שדות נבדקים רק מול ההד שהכותב החזיר. הד מוכיח');
console.log('     שהמודל קרא את ההגרלה, לא שהספר מגוון יותר — רק העין מוכיחה את זה.');
console.log('  2. מקום הפתיחה נמדד בחיפוש שם העצם האנגלי בתוך שם המקום שהכותב כתב.');
console.log('     מילה נרדפת ("a reading room" במקום "library") תדווח כ"לא תאם" למרות');
console.log('     שהכותב ציית. זה דיווח, לא חסימה, ולכן המחיר מקובל.');
console.log('  3. זיהוי בקשת הלקוחה הוא מילות מפתח, ולהלן כשל אמיתי שנתפס בבדיקה');
console.log('     הזאת עצמה — לא שנמצא בדיעבד:');
{
  const d = drawVariety({ storyIdea: 'מיה הולכת לגן עם אחותה הקטנה', recent: [], rand: seq(0.3, 0.7, 0.2, 0.9) });
  const down = Object.keys(d.standDown);
  console.log(`       "מיה הולכת לגן עם אחותה הקטנה" → ירדו: ${down.join(', ') || 'שום שדה'}`);
  console.log(`       הדמות נתפסה ("אחות"), המקום לא — וההגרלה קבעה פתיחה ב"${d.openingPlace}".`);
  console.log('       הרשימה מכילה "גן הילדים" ו"גן ילדים", אבל לא "לגן" לבדו.');
  console.log('       לא הרחבתי ל"גן" בכוונה: הוא מוכל ב"מגן", "דגן", "אגן", "עוגן",');
  console.log('       וזיהוי כזב היה מוריד את ההגרלה לשווא — וזה הכשל שהתחלנו ממנו.');
  console.log('       הכיוון הבטוח מגן על החמור מבין השניים: הקוד לעולם לא ממציא');
  console.log('       מקום מתוך מילותיה. "המקום האהוב עליו" לא ייתפס גם הוא.');
}
console.log('  4. הזיכרון הוא 6 הספרים האחרונים בלבד. ספר שביעי יכול לחזור על הראשון.');
console.log('  5. אין בדיקה שהתפנית בטקסט היא באמת מהסוג שהוגרל — אין דרך למדוד');
console.log('     "תפנית מסוג תחליף" בקוד בלי להמציא שופט.');

console.log(`\n${bad === 0 ? '✓ כל הבדיקות עברו' : `✗ ${bad} בדיקות נכשלו`}`);
process.exit(bad === 0 ? 0 : 1);
