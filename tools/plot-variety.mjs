#!/usr/bin/env node
/**
 * Does the engine write one plot five times?  (owner item 3, 2026-12-07)
 *
 * Her finding: the two law-4 test books, written independently from the same
 * thin idea, both invented "the wind takes a cloth at a picnic". She asked for a
 * free check — five DIFFERENT thin ideas, writing only, no illustrations — and a
 * short report on whether the plots repeat one template.
 *
 * ── the one variable ───────────────────────────────────────────────────────
 * Same child (name, age, gender, style), same law-4 arm, same sentence shape in
 * every idea: "נועם בן 3. הוא ממש אוהב X. שיהיה סיפור כיף." Only X moves. If the
 * five plots come out the same, the idea cannot be what made them the same.
 *
 * ── zero illustrations ─────────────────────────────────────────────────────
 * Same mechanism as tools/law4-testbooks.cjs: generate-full is resume-safe, so
 * all 13 image slots are seeded with a placeholder before it is called. The
 * story step runs; every illustration step finds its slot full and skips. No
 * pipeline code is bypassed, and `run` verifies the 13 slots afterwards.
 *
 * ── what the report can and cannot say ─────────────────────────────────────
 * It compares DECLARED structure — the writer's own places, situations, cast,
 * goal/obstacle/twist/ending — plus word-level overlap of the Hebrew text. Both
 * are arithmetic on what came back, so neither can be wrong about what it
 * counted. Neither recognises a synonym: two books that reach the same plot in
 * different words will look different here. The verdict is the owner's eye; this
 * only puts numbers under it.
 *
 * Usage, with the local server on :8080
 *   node --env-file=.env tools/plot-variety.mjs ideas                 # free, nothing called
 *   node --env-file=.env tools/plot-variety.mjs run <narrow|wide>     # 5 stories, 0 illustrations
 *   node --env-file=.env tools/plot-variety.mjs report                # free, re-reads the five
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import { createClient } from '@supabase/supabase-js';
import { law4Standard, measureLaw4, formatPlan } from '../law4.js';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const REF  = path.join(os.homedir(), 'Documents', 'lifebook-books', 'pilot-site-samples', 'fictional-reference.png');
const OUT  = path.join(os.homedir(), 'Documents', 'lifebook-books', 'plot-variety');
const BASE = process.env.PILOT_BASE || 'http://localhost:8080';
const PLACEHOLDER = 'SEED-PENDING';

const supa = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

// The child is held fixed on purpose — see "the one variable" above.
const CHILD = {
  childName: 'נועם', childAge: '3', childGender: 'בן',
  language: 'he', illustrationStyle: 'Pixar 3D',
};

// Five thin ideas in the shape of the one she approved, differing only in the
// thing the child loves. Deliberately NOT including the teddy of the two test
// books: that subject already has two plots on record.
const IDEAS = [
  ['cars',  'מכוניות',       'נועם בן 3. הוא ממש אוהב מכוניות. שיהיה סיפור כיף.'],
  ['dogs',  'כלבים',         'נועם בן 3. הוא ממש אוהב כלבים. שיהיה סיפור כיף.'],
  ['water', 'לשחק במים',     'נועם בן 3. הוא ממש אוהב לשחק במים. שיהיה סיפור כיף.'],
  ['pasta', 'לאכול פסטה',    'נועם בן 3. הוא ממש אוהב לאכול פסטה. שיהיה סיפור כיף.'],
  ['music', 'מוזיקה',        'נועם בן 3. הוא ממש אוהב מוזיקה. שיהיה סיפור כיף.'],
];

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function api(method, url, body) {
  const res = await fetch(`${BASE}${url}`, {
    method, headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { ok: res.ok, status: res.status, json };
}

const refB64 = () => {
  if (!fs.existsSync(REF)) throw new Error(`reference photo missing: ${REF}`);
  return `data:image/png;base64,${fs.readFileSync(REF).toString('base64')}`;
};

async function seedAll(bookId) {
  const { error } = await supa.from('books')
    .update({ full_images: Array.from({ length: 12 }, () => PLACEHOLDER), cover_image: PLACEHOLDER })
    .eq('book_id', bookId);
  if (error) throw new Error(`seeding failed: ${error.message}`);
}

// Proof rather than assertion: count the slots that are still the placeholder.
async function verifyNoImages(bookId) {
  const { data, error } = await supa.from('books')
    .select('cover_image, full_images').eq('book_id', bookId).single();
  if (error) throw new Error(error.message);
  const slots = [data.cover_image, ...(data.full_images || [])];
  const pending = slots.filter(v => v === PLACEHOLDER).length;
  return { pending, total: slots.length };
}

// 20 minutes, not 10. The first run died here: the water book took three
// writing attempts plus an editor round plus a replacement round — over 11
// minutes of legitimate work — and the tool gave up while the pipeline was
// still writing, which also meant the last two books were never started.
async function waitForStory(bookId, t0) {
  for (let i = 0; i < 300; i++) {
    await sleep(4000);
    const r = await api('GET', `/api/books/${bookId}`);
    const s = r.json.book?.generatedBook;
    if (s?.pages?.length) {
      console.log(`  סיפור נכתב +${Math.round((Date.now() - t0) / 1000)}ש — ${s.pages.length} עמודים`);
      return r.json.book;
    }
    if (s?.generationStatus === 'failed') { console.log('  הצינור דיווח כשל'); return r.json.book; }
  }
  throw new Error('story did not arrive within 20 minutes');
}

function idsFile() { return path.join(OUT, 'bookids.json'); }
function remember(key, bookId, variant) {
  fs.mkdirSync(OUT, { recursive: true });
  let m = {}; try { m = JSON.parse(fs.readFileSync(idsFile(), 'utf8')); } catch { /* first */ }
  m[key] = { bookId, variant };
  fs.writeFileSync(idsFile(), JSON.stringify(m, null, 2));
}

async function run(variant) {
  if (variant !== 'narrow' && variant !== 'wide') {
    throw new Error('ציין זרוע: narrow או wide. הכלי לא ינחש תקן — כל חמשת הספרים חייבים להיכתב תחת אותו תקן.');
  }
  console.log(`כל חמשת הספרים נכתבים תחת ${law4Standard(CHILD.childAge, variant).label}`);
  let known = {}; try { known = JSON.parse(fs.readFileSync(idsFile(), 'utf8')); } catch { /* first run */ }
  for (const [key, subject, storyIdea] of IDEAS) {
    console.log(`\n── ${key} (${subject})`);
    // Resume: an idea already written is never written twice. A re-run after a
    // crash must not pay for the stories that already exist.
    if (known[key]) {
      const r = await api('GET', `/api/books/${known[key].bookId}`);
      const s = r.json.book?.generatedBook;
      if (s?.pages?.length) {
        console.log(`  קיים כבר — ${known[key].bookId} (${s.pages.length} עמודים). לא נכתב מחדש.`);
        continue;
      }
    }
    const created = await api('POST', '/api/books/create', { ...CHILD, storyIdea, croppedPhoto: refB64() });
    if (!created.ok) throw new Error(`create failed: ${JSON.stringify(created.json)}`);
    const bookId = created.json.bookId;
    remember(key, bookId, variant);
    console.log(`  bookId ${bookId}`);
    await seedAll(bookId);
    const t0 = Date.now();
    const gen = await api('POST', `/api/books/${bookId}/generate-full`, { law4Variant: variant });
    if (!gen.ok) throw new Error(`generate-full failed: ${JSON.stringify(gen.json)}`);
    const book = await waitForStory(bookId, t0);
    const rec = book?.generatedBook?.law3Record;
    if (rec) console.log(`  חוק 3: ${rec.storyAttempts} ניסיונות · נשלח ${rec.postEditVerdict} · ${rec.ladder}`);
    if (book?.generatedBook?.generationStatus === 'failed') console.log('  הספר נחסם — הטקסט קיים אבל לא היה יוצא ללקוחה');
    const v = await verifyNoImages(bookId);
    console.log(`  משבצות איור שלא נגעו בהן: ${v.pending}/${v.total}`);
  }
  console.log('\nהכתיבה הסתיימה. לדוח:  node --env-file=.env tools/plot-variety.mjs report');
}

// ── the comparison ──────────────────────────────────────────────────────────

// Hebrew function words, stripped so the overlap measures content and not
// grammar. Every list of this kind knows only its own words; that is stated in
// the report rather than hidden.
const STOP = new Set(`את של עם על אל מן כי גם רק כל כמו אבל או אז זה זאת הוא היא הם הן אני אתה היה הייתה היו יש אין לא כן אחר אחרי לפני שם פה כאן מה מי איך למה עוד שוב ככה אותו אותה אותם לו לה להם לי אז ואז הנה כבר עד בלי בין תוך ליד מול אצל ו ה ב ל כ מ ש`.split(/\s+/));

const words = (t) => String(t || '')
  .replace(/[\u0591-\u05C7]/g, '')
  .replace(/[^\u0590-\u05FF\s]/g, ' ')
  .split(/\s+/).filter(w => w.length > 1 && !STOP.has(w));

const storyWords = s => s.pages.flatMap(p => words(p.text));
const trigrams = (ws) => { const out = []; for (let i = 0; i + 2 < ws.length; i++) out.push(ws.slice(i, i + 3).join(' ')); return out; };
const jaccard = (a, b) => { const A = new Set(a), B = new Set(b); let n = 0; for (const x of A) if (B.has(x)) n++; return A.size + B.size - n ? n / (A.size + B.size - n) : 0; };

// The motifs worth counting are the ones she already flagged plus the usual
// children's-book furniture. A family hits if ANY of its words appears.
const MOTIFS = [
  ['רוח / משהו עף',        ['רוח', 'עף', 'עפה', 'התעופף', 'נסחף']],
  ['פיקניק / שמיכה / סל',  ['פיקניק', 'שמיכה', 'סל', 'סלסלה']],
  ['אבד ונמצא',            ['אבד', 'אבדה', 'נעלם', 'נעלמה', 'חיפש', 'חיפשו', 'מצא', 'מצאה', 'נמצא']],
  ['נפילה',                ['נפל', 'נפלה', 'נפלו', 'מפיל']],
  ['גן / פארק',            ['פארק', 'גן', 'גינה', 'מגלשה', 'נדנדה']],
  ['מים / שלולית',         ['מים', 'שלולית', 'נחל', 'ברז', 'גשם']],
  ['עץ / גבעה',            ['עץ', 'ענף', 'גבעה', 'גבוה']],
  ['דמות חדשה שעוזרת',     ['עזר', 'עזרה', 'עזרו', 'הושיט', 'הראה', 'הראתה']],
  ['סיום במיטה / לילה',    ['מיטה', 'שינה', 'נרדם', 'לילה', 'פיג׳מה', 'פיגמה']],
  ['חזרה הביתה',           ['הביתה', 'בבית']],
];

function load() {
  let m; try { m = JSON.parse(fs.readFileSync(idsFile(), 'utf8')); }
  catch { throw new Error(`אין קובץ ספרים ב-${idsFile()} — הריצי קודם run`); }
  return m;
}

async function report() {
  const map = load();
  const books = [];
  for (const [key, subject] of IDEAS.map(([k, s]) => [k, s])) {
    const rec = map[key];
    if (!rec) { console.log(`(חסר ספר ל-${key})`); continue; }
    const r = await api('GET', `/api/books/${rec.bookId}`);
    const s = r.json.book?.generatedBook;
    if (!s?.pages?.length) { console.log(`(אין סיפור על ${key} / ${rec.bookId})`); continue; }
    const standard = law4Standard(CHILD.childAge, rec.variant);
    const m = measureLaw4(s, { childAge: CHILD.childAge, childName: CHILD.childName, standard, singlePlaceRequested: false });
    books.push({ key, subject, bookId: rec.bookId, variant: rec.variant, s, m });
  }
  if (!books.length) throw new Error('לא נמצא אף סיפור');

  const L = [];
  const rule = '='.repeat(78);
  L.push(rule);
  L.push(`חמישה רעיונות דלים — האם העלילה אחת?   ${new Date().toISOString().slice(0, 10)}`);
  L.push(rule);
  L.push(`הילד זהה בכל החמישה: ${CHILD.childName}, גיל ${CHILD.childAge}, ${CHILD.childGender}.`);
  L.push(`התקן זהה בכל החמישה: ${law4Standard(CHILD.childAge, books[0].variant).label}.`);
  L.push('המשתנה היחיד הוא מה שהילד אוהב. לכן דמיון בין הספרים אינו הרעיון — הוא המנוע.');
  L.push('אף איור לא נוצר.');

  for (const b of books) {
    const plan = b.s.scenePlan || { places: [], cast: [], plot: {} };
    const placeName = id => plan.places.find(p => p.id === id)?.name || id || '—';
    const seq = b.s.pages.map(p => p.place);
    L.push('');
    L.push('-'.repeat(78));
    L.push(`${b.subject}  ·  ${b.bookId.substring(0, 8)}  ·  "${b.s.title}" / "${b.s.subtitle}"`);
    L.push(`  מקומות: ${plan.places.map(p => p.name).join(' | ')}`);
    L.push(`  רצף העמודים: ${seq.map(placeName).join(' → ')}`);
    L.push(`  סיטואציות: ${b.s.pages.map(p => p.situation).join(' → ')}`);
    L.push(`  דמויות: ${plan.cast.map(c => `${c.nameInStory}${c.companion ? ' (מלווה)' : ''}${c.metInStory ? ' (נפגש בסיפור)' : ''} — ${c.role}`).join(' / ')}`);
    L.push(`  מטרה:   ${plan.plot?.goal || '—'}`);
    L.push(`  מכשול:  ${plan.plot?.obstacle || '—'}`);
    L.push(`  תפנית:  ${plan.plot?.twist || '—'}`);
    L.push(`  סיום:   ${plan.plot?.ending || '—'}`);
    L.push(`  שער חוק 4: ${b.m.blocking ? 'עובר' : 'נכשל — ' + b.m.failures.join('; ')}`);
    const rec = b.s.law3Record;
    L.push(`  חוק 3: ${rec ? `${rec.storyAttempts} ניסיונות · לפני עריכה ${rec.preEditVerdict} · נשלח ${rec.postEditVerdict} · ${rec.ladder}` : 'אין רשומה'}`);
  }

  // Shape, counted rather than described.
  L.push('');
  L.push(rule);
  L.push('שלד העלילה — האם אותו שלד חמש פעמים');
  L.push(rule);
  L.push('ספר            פתיחה            סיום             חוזר לפתיחה?   מספר מקומות');
  for (const b of books) {
    const plan = b.s.scenePlan || { places: [] };
    const nm = id => plan.places.find(p => p.id === id)?.name || id || '—';
    const first = b.s.pages[0]?.place, last = b.s.pages[b.s.pages.length - 1]?.place;
    L.push(`${b.subject.padEnd(14)} ${nm(first).padEnd(17)} ${nm(last).padEnd(17)} ${
      (first && first === last ? 'כן' : 'לא').padEnd(14)} ${plan.places.length}`);
  }
  L.push('');
  L.push(`אותה סיטואציה בעמוד 0 בכל הספרים: ${new Set(books.map(b => b.s.pages[0]?.situation)).size === 1 ? 'כן — ' + books[0].s.pages[0]?.situation : 'לא'}`);
  L.push(`אותה סיטואציה בעמוד האחרון: ${new Set(books.map(b => b.s.pages[11]?.situation)).size === 1 ? 'כן — ' + books[0].s.pages[11]?.situation : 'לא'}`);

  // Motifs.
  L.push('');
  L.push(rule);
  L.push('מוטיבים — בכמה ספרים מתוך חמישה מופיע כל אחד');
  L.push(rule);
  const allTexts = books.map(b => ({ key: b.subject, ws: new Set(storyWords(b.s)) }));
  for (const [label, fam] of MOTIFS) {
    const hits = allTexts.filter(t => fam.some(w => t.ws.has(w)));
    L.push(`${String(hits.length)}/${books.length}  ${label.padEnd(22)} ${hits.map(h => h.key).join(', ') || '—'}`);
  }

  // Word overlap.
  L.push('');
  L.push(rule);
  L.push('חפיפת מילים בין כל זוג ספרים (0 = שונה לגמרי, 1 = זהה)');
  L.push(rule);
  for (let i = 0; i < books.length; i++) {
    for (let j = i + 1; j < books.length; j++) {
      const a = storyWords(books[i].s), b = storyWords(books[j].s);
      L.push(`${books[i].subject.padEnd(13)} ↔ ${books[j].subject.padEnd(13)}  מילים ${jaccard(a, b).toFixed(2)}   שלשות ${jaccard(trigrams(a), trigrams(b)).toFixed(2)}`);
    }
  }
  const shared = new Map();
  books.forEach(b => new Set(trigrams(storyWords(b.s))).forEach(t => shared.set(t, (shared.get(t) || 0) + 1)));
  const multi = [...shared.entries()].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]);
  L.push('');
  L.push(`שלשות מילים שחוזרות בשלושה ספרים או יותר: ${multi.length}`);
  for (const [t, n] of multi.slice(0, 25)) L.push(`  ${n}/${books.length}  ${t}`);

  L.push('');
  L.push(rule);
  L.push('מה הבדיקה הזאת לא יודעת');
  L.push(rule);
  L.push('· המוטיבים נמדדים ברשימת מילים, והיא מכירה רק את המילים שבתוכה. "בד שנסחף');
  L.push('  ברוח" ייתפס; "מפית שהרוח לקחה" ייתפס רק דרך "רוח". מוטיב שלא ברשימה לא קיים כאן.');
  L.push('· חפיפת מילים לא מכירה מילים נרדפות. שני ספרים עם אותה עלילה בניסוח אחר');
  L.push('  יקבלו ציון נמוך ויראו שונים.');
  L.push('· המטרה, המכשול והתפנית מושווים כטקסט אנגלי שהכותב הצהיר — מי שמנסח אותו');
  L.push('  דבר בשתי דרכים ייראה כשני דברים. את ההשוואה האמיתית עושה העין.');
  L.push('· חמישה ספרים הם חמישה ספרים. זה לא מדגם, זאת הצצה.');

  const text = L.join('\n');
  console.log('\n' + text);
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, 'plot-variety-report.txt');
  fs.writeFileSync(file, text + '\n', 'utf8');
  // The full story of each book beside the report, so her eye has the texts.
  for (const b of books) {
    const lines = [`${b.subject} · ${b.bookId}`, `כותרת: ${b.s.title}`, `כותרת משנה: ${b.s.subtitle}`, ''];
    b.s.pages.forEach((p, i) => lines.push(`עמוד ${i}`, String(p.text || '').trim(), ''));
    lines.push(formatPlan(b.s, b.m));
    fs.writeFileSync(path.join(OUT, `story-${b.key}.txt`), lines.join('\n') + '\n', 'utf8');
  }
  console.log(`\nנשמר: ${file}  (וחמישה קבצי סיפור לידו)`);
}

function ideas() {
  console.log('חמישה רעיונות דלים, זהים בצורתם — רק מה שהילד אוהב משתנה:\n');
  IDEAS.forEach(([k, s, idea], i) => console.log(`${i + 1}. ${idea}   [${k}]`));
  console.log(`\nילד זהה בכל החמישה: ${CHILD.childName}, גיל ${CHILD.childAge}, ${CHILD.childGender}, סגנון ${CHILD.illustrationStyle}.`);
  console.log('כתיבה בלבד — 13 משבצות האיור ימולאו מראש, ואף איור לא ייוצר.');
  console.log('הפקודה הזאת לא קראה לשום מודל ולא עלתה כלום.');
}

const [cmd, a] = process.argv.slice(2);
try {
  if (cmd === 'ideas') ideas();
  else if (cmd === 'run') await run(a);
  else if (cmd === 'report') await report();
  else { console.log('ideas | run <narrow|wide> | report'); process.exit(1); }
} catch (e) { console.error(`\n${e.message}`); process.exit(1); }
