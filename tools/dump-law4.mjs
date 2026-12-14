#!/usr/bin/env node
// Proves law 4's gate in BOTH directions, on hand-built stories, before it is
// allowed anywhere near a paid call. Owner standard: a gate that only ever
// fires is as useless as one that never does, and a gate fix must be shown to
// work in both directions.
//
// Read-only: no AI call, no DB write, nothing paid.
// Usage: node tools/dump-law4.mjs

//
// This file keeps its OWN fixture rather than sharing
// tools/debug/_fixture-law4-book.mjs, on purpose: that one is an English
// 12-page book with a plain cast, and the cases here need this exact shape — a
// Hebrew story, age 3, a companion from the customer's request, and a secondary
// CHILD whose look is the one case law 1.3's ownership test cannot help with.
// The price of the second fixture is that every new declared field has to be
// added to both, and section 1 is what makes that failure loud instead of
// silent. The cover's own gate is proved in tools/debug/law4-cover-gate.mjs and
// is deliberately not duplicated in the catalogue below.
import { measureLaw4, law4Standard, castLookSentence, formatPlan, shouldWarnAboutSinglePlace, DEEDS, COVER_ANGLES }
  from '../law4.js';
import { protectAppearance, stripAppearanceWords } from '../law1.js';

// A story that satisfies every count, built once and then broken one way at a
// time. Built as a function rather than a literal so each case gets a clean
// copy and a mutation cannot leak into the next case.
function goodStory() {
  const place = ['home', 'home', 'home', 'home', 'path', 'path', 'path', 'path', 'hill', 'hill', 'hill', 'hill'];
  const situation = ['quiet moment', 'discovery', 'obstacle', 'discovery', 'help', 'obstacle',
                     'discovery', 'help', 'climax', 'quiet moment', 'coming home', 'coming home'];
  // bear is the COMPANION — the child's own teddy, named in the customer's
  // request. mum is a counted character who was there from page 0; the fox is
  // the one met during the story. That shape is the owner's rule 2026-12-07,
  // and the old fixture (teddy + fox, both counted) would now rightly fail.
  const chars = place.map((_, i) => (i >= 3 ? ['bear', 'fox'] : ['bear', 'mom']));
  // Twelve distinct deeds, taken from the list rather than typed, so a renamed
  // deed breaks here in section 1 instead of quietly turning every later case
  // into a test that passes on the baseline's own failure.
  const deed = Object.keys(DEEDS).slice(0, 12);
  return {
    title: 'נועם והדובי שעף',
    subtitle: 'סיפור על רוח',
    // The cover: one moment, the page it re-uses, and its own camera. Owner item
    // 3, 2026-12-13 — the cover of 58ed6731 and its page 8 were one drawing.
    coverMoment: 'The young storybook hero holds a small brown teddy bear up against the wind on the open hill, both arms around it.',
    coverFromPage: 8,
    coverAngle: Object.keys(COVER_ANGLES)[0],
    scenePlan: {
      places: [
        { id: 'home', name: 'the kitchen', look: 'a low wooden table, flour on it' },
        { id: 'path', name: 'the path behind the houses', look: 'tall grass either side' },
        { id: 'hill', name: 'the hill above the field', look: 'open sky, one bent tree' },
      ],
      cast: [
        { id: 'bear', nameInStory: 'דובי', look: 'a small brown teddy bear with one ear sewn back on', role: 'the thing the hero is trying to keep', companion: true },
        { id: 'mom',  nameInStory: 'אמא',  look: 'a woman with a dark bob and round glasses', role: 'sends them out and sets the rule they break' },
        { id: 'fox',  nameInStory: 'שועל', look: 'a thin young fox with a white chest and a crooked tail', role: 'takes the bear, then helps get it back', metInStory: true },
      ],
      plot: { goal: 'keep the bear safe', obstacle: 'the wind takes it onto the hill', twist: 'the fox was carrying it home, not stealing it', ending: 'the bear is back on the pillow, muddy' },
    },
    pages: place.map((pl, i) => ({
      text: i >= 3 ? `נועם ודובי ראו שועל.` : `נועם החזיק את דובי.`,
      imagePrompt: i === 8
        ? 'Wide establishing shot of the hill opening onto the whole valley below'
        : `Full-body shot of the young storybook hero at ${pl}`,
      place: pl,
      sceneChange: `change ${i}`,
      situation: situation[i],
      deed: deed[i],
      characters: chars[i],
      wow: i === 8,
      humour: i === 5,
      warmth: i === 11,
    })),
  };
}

const STD = law4Standard(3, 'narrow');   // 3 places, <=4 consecutive
const opts = { childAge: 3, childName: 'נועם', standard: STD };

// Each case: a label, a mutation, and the substring that MUST appear in the
// failure list. Asserting on the message and not only on the count, so a case
// cannot pass by failing for the wrong reason.
const BREAKS = [
  ['מקום אחד פחות מהתקן', s => { s.scenePlan.places.pop(); s.pages.forEach(p => { if (p.place === 'hill') p.place = 'path'; }); }, 'מקומות שונים'],
  ['רצף ארוך מדי',        s => { s.pages.forEach(p => { p.place = 'home'; }); s.scenePlan.places = s.scenePlan.places.slice(0, 1); }, 'רצף באותו מקום'],
  ['מקום שלא הוכרז',      s => { s.pages[2].place = 'attic'; }, 'מקום שלא הוכרז'],
  ['דמות שלא הוכרזה',     s => { s.pages[2].characters = ['dragon']; }, 'דמויות בעמוד שאינן ברשימת הדמויות'],
  ['דמות אחת בלבד',       s => { s.scenePlan.cast.pop(); s.pages.forEach(p => { p.characters = ['bear', 'mom']; }); }, 'דמויות משנה נספרות: 1'],
  ['דמות שנייה מאוחרת',   s => { s.pages.forEach((p, i) => { p.characters = i >= 7 ? ['bear', 'mom', 'fox'] : ['bear']; }); }, 'הדמות השנייה נכנסת בעמ׳ 8'.replace('׳', "'")],
  // The owner's complaint itself, as a gate case (2026-12-07): the teddy from
  // her request plus mum is NOT two secondary characters. It is one, and a
  // companion she already owned. Before this rule both test books passed here.
  ['המלווה מהבקשה + אמא בלבד', s => {
    s.scenePlan.cast = s.scenePlan.cast.filter(c => c.id !== 'fox');
    s.pages.forEach(p => { p.characters = ['bear', 'mom']; });
    s.pages.forEach(p => { p.text = 'נועם החזיק את דובי.'; });
  }, 'דמויות משנה נספרות: 1'],
  ['אין דמות שנפגשת בסיפור', s => { s.scenePlan.cast.find(c => c.id === 'fox').metInStory = false; },
    'דמויות שהילד פוגש בתוך הסיפור: 0'],
  ['דמות ללא מראה',       s => { s.scenePlan.cast[1].look = ''; }, 'דמויות ללא מראה קבוע'],
  ['דמות ללא תפקיד',      s => { s.scenePlan.cast[0].role = ''; }, 'דמויות בלי תפקיד מוצהר'],
  ['דמות בטקסט ולא ברשימה', s => { s.pages[0].text = 'נועם ראה שועל בחלון.'; }, 'דמות בטקסט שלא הוכרזה'],
  ['אותו שינוי פעמיים',   s => { s.pages[1].sceneChange = s.pages[0].sceneChange; }, 'מצהירים על אותו שינוי'],
  ['שינוי ריק',           s => { s.pages[1].sceneChange = ''; }, 'עמודים ללא תיאור מה השתנה'],
  ['סיטואציה לא מוכרת',   s => { s.pages[4].situation = 'vibes'; }, 'סיטואציה לא מוכרת'],
  ['פחות מ-4 סוגי סיטואציה', s => { s.pages.forEach(p => { p.situation = 'discovery'; }); }, 'סוגי סיטואציה שונים: 1'],
  ['אין עמוד וואו',       s => { s.pages.forEach(p => { p.wow = false; }); }, 'אין עמוד וואו'],
  ['שני עמודי וואו',      s => { s.pages[2].wow = true; }, 'עמודי וואו מסומנים'],
  ['וואו שאינו wide',     s => { s.pages[8].imagePrompt = 'Close-up of a leaf'; }, 'אינו נפתח'],
  ['מכשול לא הוכרז',      s => { s.scenePlan.plot.obstacle = ''; }, 'העלילה לא הוכרזה: מכשול'],
  ['אין עמוד הומור',      s => { s.pages.forEach(p => { p.humour = false; }); }, 'אין עמוד הומור'],
  ['אין עמוד חום',        s => { s.pages.forEach(p => { p.warmth = false; }); }, 'אין עמוד חום'],
  // Measured on the real first test book (411e67a3, 2026-12-07): the writer
  // declared an entry with id "hero" at the head of the cast, three attempts
  // running. Two separate cases, because there are two ways to say "the hero".
  ['הגיבור ברשימה לפי id', s => {
    s.scenePlan.cast.unshift({ id: 'hero', nameInStory: 'נועם', look: 'Use the supplied visual reference.', role: 'the hero' });
    s.pages.forEach(p => { p.characters = ['hero', ...p.characters]; });
  }, 'הגיבור הוכרז ברשימת הדמויות'],
  ['הגיבור ברשימה לפי שם', s => {
    s.scenePlan.cast.unshift({ id: 'noam-the-boy', nameInStory: 'נועם', look: 'a small boy with dark curls', role: 'the hero' });
    s.pages.forEach(p => { p.characters = ['noam-the-boy', ...p.characters]; });
  }, 'הגיבור הוכרז ברשימת הדמויות'],
];

let bad = 0;
const ok = (cond, label, detail) => {
  console.log(`${cond ? '  ✓' : '  ✗'} ${label.padEnd(26)} ${detail}`);
  if (!cond) bad++;
};

console.log('1. הספר התקין חייב לעבור — אחרת כל השאר חסר משמעות');
{
  const m = measureLaw4(goodStory(), opts);
  ok(m.blocking, 'ספר תקין', m.blocking
    ? `${m.counts.places} מקומות, רצף ${m.counts.worstRun}, ${m.counts.cast} דמויות, ${m.counts.situations} סיטואציות`
    : m.failures.join(' | '));
  // The positive direction of the companion rule: three cast entries, of which
  // one is a companion that must NOT be counted, and one of the two counted is
  // met during the story.
  ok(m.counts.cast === 2 && m.counts.companions === 1 && m.counts.met === 1,
    'המלווה לא נספר', `נספרות=${m.counts.cast} מלווים=${m.counts.companions} נפגשות=${m.counts.met}`);
}

console.log('\n2. כל פגם חייב להיתפס, ובהודעה הנכונה');
for (const [label, breakIt, expect] of BREAKS) {
  const s = goodStory();
  breakIt(s);
  const m = measureLaw4(s, opts);
  const hit = m.failures.some(f => f.includes(expect));
  ok(!m.blocking && hit, label, hit ? m.failures.find(f => f.includes(expect)) : `לא נתפס. קיבלתי: ${m.failures.join(' | ') || '(שום כשל)'}`);
}

console.log('\n3. בקשת הלקוח גוברת על התקן — מקום אחד, בדגל מפורש');
{
  const s = goodStory();
  s.pages.forEach(p => { p.place = 'home'; });
  s.scenePlan.places = s.scenePlan.places.slice(0, 1);
  s.pages.forEach((p, i) => { p.sceneChange = `corner ${i}`; });
  const withFlag = measureLaw4(s, { ...opts, singlePlaceRequested: true });
  const without  = measureLaw4(s, opts);
  ok(withFlag.blocking, 'עם דגל — עובר', withFlag.failures.join(' | ') || 'אין כשלים');
  ok(!without.blocking, 'בלי דגל — נחסם', without.failures.join(' | '));
}

console.log('\n4. התקן לפי גיל');
{
  const five = law4Standard(5);
  const three = law4Standard(3, 'narrow');
  const threeWide = law4Standard(3, 'wide');
  ok(five.minPlaces === 4 && five.maxConsecutive === 3 && five.settled === true, 'גיל 5+', JSON.stringify(five));
  ok(three.minPlaces === 3 && three.maxConsecutive === 4 && three.settled === false, 'גיל 3, זרוע א׳', JSON.stringify(three));
  ok(threeWide.minPlaces === 4 && threeWide.maxConsecutive === 3 && threeWide.settled === false, 'גיל 3, זרוע ב׳', JSON.stringify(threeWide));
}

console.log('\n5. המראה הקבוע של דמויות המשנה — ומסנן חוק 1.3 אסור לו לגעת בו');
{
  // The look used here is a secondary CHILD, and that is the whole point.
  //
  // Two earlier versions of this test proved nothing, and the control is what
  // said so. First a teddy bear and a fox ("one ear sewn back on", "a crooked
  // tail"): the filter has no pattern for any of it, so nothing was ever at
  // risk. Then an elderly neighbour with "short grey curls and olive skin":
  // "neighbour" is one of law 1.3's own OTHER_ANCHOR words, so its ownership
  // test already spared the look and the sentinels were still idle.
  //
  // A secondary child is the case where ownership CANNOT help, by deliberate
  // design recorded in law1.js: "boy", "girl", "child" and "kid" are the words
  // the story prompt forbids for the hero, which makes them likelier to be the
  // hero in disguise than someone else, so the filter treats them as the hero
  // and strips their appearance. The comment there says in as many words that a
  // secondary child "gets it back from the cast look that law 4 splices in by
  // code". This is that sentence, under test.
  const s = goodStory();
  // Targeted by id, not by index: the cast gained an entry when the companion
  // rule landed, and an index here would silently test the wrong character.
  s.scenePlan.cast[s.scenePlan.cast.findIndex(c => c.id === 'fox')] = {
    id: 'fox', nameInStory: 'שועל',
    look: 'an older boy with short dark curls and freckles across his nose, in a red coat',
    role: 'finds the bear and keeps it dry', metInStory: true,
  };
  const line = castLookSentence(s, 5, protectAppearance);
  const composed = `Full-body shot of the young storybook hero reaching up. ${line}`;
  const r = stripAppearanceWords(composed);
  const kept = r.text.includes('short dark curls') && r.text.includes('freckles across his nose');
  ok(kept, 'המראה נשמר במלואו', r.text);
  ok(r.removed.length === 0, 'שום דבר לא הוסר', `הוסר: ${r.removed.join(' | ') || '0'}`);
  ok(r.spared.length > 0, 'ודווח במפורש כנשמר', r.spared.join(' | ') || 'לא דווח');

  // The control, and the reason this section is worth anything: the SAME
  // sentence without the sentinels. The filter has no notion of who "the
  // secondary characters" are — that phrase is not one of its anchors — so it
  // falls back to its safe default and treats the look as the child's. It
  // strips it. That is correct behaviour for the filter and fatal for the cast,
  // and it is what the sentinels exist to prevent.
  const unprotected = stripAppearanceWords(`Full-body shot of the young storybook hero reaching up. ${castLookSentence(s, 5)}`);
  ok(unprotected.removed.length > 0, 'ביקורת: בלי הגנה כן נגרע',
    `הוסר: ${unprotected.removed.join(' | ') || 'שום דבר — ההגנה לא נבדקה באמת'}`);
  console.log(`     בלי הגנה הטקסט היה יוצא כך: ${unprotected.text}`);

  // Page with nobody on it gets no sentence at all, rather than an empty claim.
  const alone = { ...s, pages: s.pages.map(p => ({ ...p, characters: [] })) };
  ok(castLookSentence(alone, 0, protectAppearance) === '', 'עמוד בלי דמויות — אין משפט', '""');

  // The hero's own look must never be spliced, because what IS spliced is
  // protected, and protected means the law 1.3 filter is forbidden to touch it.
  // This is the one place where law 4's mechanism could become a hole straight
  // through law 1.3, so it is tested with the worst case: a hero entry whose
  // look is a full appearance sentence, present on the page.
  const withHero = goodStory();
  withHero.scenePlan.cast.unshift({
    id: 'hero', nameInStory: 'נועם',
    look: 'a small boy with light brown hair and green eyes',
    role: 'the hero',
  });
  withHero.pages.forEach(p => { p.characters = ['hero', ...p.characters]; });
  const heroLine = castLookSentence(withHero, 5, protectAppearance, 'נועם');
  ok(!heroLine.includes('light brown hair') && !heroLine.includes('green eyes'),
    'מראה הגיבור לא מודבק', heroLine || '(אין משפט)');
  ok(heroLine.includes('teddy bear'), 'ושל דמויות המשנה כן', heroLine);
  // And the whole prompt must come out of the filter without the hero's hair,
  // which is the only measurement that matters here.
  const heroComposed = stripAppearanceWords(`Full-body shot of the young storybook hero. ${heroLine}`);
  ok(!heroComposed.text.includes('light brown hair'), 'והפרומפט שיוצא נקי ממנו', heroComposed.text);
}

console.log('\n6. אזהרת "מקום אחד" — מזהירה, לא מחליטה');
{
  ok(!!shouldWarnAboutSinglePlace('שכל הסיפור בבית, לא לצאת מהחדר'), 'ניסוח מגביל — מזהיר', JSON.stringify(shouldWarnAboutSinglePlace('שכל הסיפור בבית, לא לצאת מהחדר')));
  ok(shouldWarnAboutSinglePlace('נועם בן 3. הוא ממש אוהב את הדובי שלו. שיהיה סיפור כיף.') === null, 'הרעיון המאושר — שותק', 'null');
  console.log('     (האזהרה לא מכבה שום תקן. הפטור הוא דגל שמישהו מדליק, כי שום');
  console.log('      בדיקה לא יודעת להבדיל בין "מתחיל בבית" ל"כל הסיפור בבית".)');
}

console.log(`\n${'='.repeat(78)}`);
console.log('תוכנית הסצנות של הספר התקין, כפי שתוצג לפני כל איור:');
console.log('='.repeat(78));
const good = goodStory();
console.log(formatPlan(good, measureLaw4(good, opts)));

console.log(bad === 0 ? `\n✓ כל המקרים נכונים בשני הכיוונים` : `\n✗ ${bad} מקרים שגויים`);
process.exit(bad === 0 ? 0 : 1);
