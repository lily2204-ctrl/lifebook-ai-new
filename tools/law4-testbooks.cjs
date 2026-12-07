#!/usr/bin/env node
'use strict';
/**
 * The two law-4 test books (owner-approved 2026-12-07).
 *
 * One story idea, approved verbatim, used for BOTH books, so the only
 * difference between them is the standard under test:
 *
 *   arm א  law4Variant=narrow  → 3 places, up to 4 consecutive pages in one
 *   arm ב  law4Variant=wide    → 4 places, up to 3 consecutive pages in one
 *
 * Ages 2-4 have no approved standard; these two books are how it gets chosen,
 * by the owner's eye, which is why the arms must differ in nothing else.
 *
 * The owner set two stopping points, and this tool exists to honour them
 * without modifying the shipping pipeline:
 *
 *   1. The scene plan of each book is shown BEFORE one illustration is paid for.
 *   2. Generation stops after the FIRST illustration of each book.
 *
 * How it stops without touching the pipeline: generate-full is resume-safe — it
 * reads coverImage/fullImages AFTER the story step and skips every slot already
 * filled. So `plan` seeds all 13 slots with a placeholder (story runs, zero
 * illustrations), `cover` clears the cover slot only (exactly one illustration),
 * and `rest` clears what is left. No pipeline code is bypassed.
 *
 * Usage, with the local server running on :8080
 *   node --env-file=.env tools/law4-testbooks.cjs dryrun        # free, nothing called
 *   node --env-file=.env tools/law4-testbooks.cjs plan          # 2 stories, 0 illustrations
 *   node --env-file=.env tools/law4-testbooks.cjs plan narrow   # one arm only
 *   node --env-file=.env tools/law4-testbooks.cjs replan <bookId>   # rewrite the story only
 *   node --env-file=.env tools/law4-testbooks.cjs cover <bookId>    # exactly ONE illustration
 *   node --env-file=.env tools/law4-testbooks.cjs rest <bookId>     # the remaining twelve
 *   node --env-file=.env tools/law4-testbooks.cjs show <bookId>     # re-print the plan, free
 *   node --env-file=.env tools/law4-testbooks.cjs text <bookId>     # the story itself, free
 */

const fs   = require('fs');
const path = require('path');
const os   = require('os');

const REPO  = path.join(__dirname, '..');
const REF   = path.join(os.homedir(), 'Documents', 'lifebook-books', 'pilot-site-samples', 'fictional-reference.png');
const OUT   = path.join(os.homedir(), 'Documents', 'lifebook-books', 'law4-testbooks');
const DEBUG = path.join(__dirname, 'debug');
const BASE  = process.env.PILOT_BASE || 'http://localhost:8080';
const PLACEHOLDER = 'SEED-PENDING';

const sharp = require(path.join(os.homedir(), 'node_modules', 'sharp'));
const { createClient } = require(path.join(REPO, 'node_modules', '@supabase/supabase-js'));
const supa = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
// The live law-4 module, imported rather than re-typed: a report that
// re-implements the measurement reports on a copy of the rule.
const law4 = require(path.join(REPO, 'law4.js'));

// The fictional child, and the story idea exactly as the owner approved it.
// Not one word of it is this tool's invention.
const CHILD = {
  childName:   'נועם',
  childAge:    '3',
  childGender: 'בן',
  language:    'he',
  illustrationStyle: 'Pixar 3D',
  storyIdea: 'נועם בן 3. הוא ממש אוהב את הדובי שלו. שיהיה סיפור כיף.',
};

const ARMS = {
  narrow: 'זרוע א׳ — 3 מקומות, עד 4 עמודים רצופים במקום אחד',
  wide:   'זרוע ב׳ — 4 מקומות, עד 3 עמודים רצופים במקום אחד',
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function api(method, url, body) {
  const res = await fetch(`${BASE}${url}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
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

async function createBook(variant) {
  const created = await api('POST', '/api/books/create', { ...CHILD, croppedPhoto: refB64() });
  if (!created.ok) throw new Error(`create failed: ${JSON.stringify(created.json)}`);
  const bookId = created.json.bookId;
  console.log(`\n── ${ARMS[variant]}`);
  console.log(`bookId ${bookId}`);
  return bookId;
}

// Fill every image slot so the story step runs and the illustration steps have
// nothing to do. This is the whole mechanism behind "plan before paying".
async function seedAll(bookId) {
  const { error } = await supa.from('books')
    .update({ full_images: Array.from({ length: 12 }, () => PLACEHOLDER), cover_image: PLACEHOLDER })
    .eq('book_id', bookId);
  if (error) throw new Error(`seeding failed: ${error.message}`);
}

async function waitForStory(bookId, t0) {
  for (let i = 0; i < 120; i++) {
    await sleep(4000);
    const r = await api('GET', `/api/books/${bookId}`);
    const pages = r.json.book?.generatedBook?.pages;
    if (pages?.length) {
      console.log(`story written +${Math.round((Date.now() - t0) / 1000)}s — ${pages.length} pages`);
      return r.json.book;
    }
    if (r.json.book?.generatedBook?.generationStatus === 'failed') {
      console.log('pipeline reported FAILED');
      return r.json.book;
    }
  }
  throw new Error('story did not arrive within 8 minutes');
}

// The plan, measured and printed from what the writer actually returned.
function printPlan(book, variant) {
  const story = book?.generatedBook;
  if (!story?.pages?.length) { console.log('no story on the book — nothing to measure'); return null; }
  const standard = law4.law4Standard(CHILD.childAge, variant);
  const m = law4.measureLaw4(story, {
    childAge: CHILD.childAge, childName: CHILD.childName, standard, singlePlaceRequested: false,
  });
  const text = law4.formatPlan(story, m);
  console.log('\n' + text);
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `scene-plan-${variant}-${book.bookId || 'book'}.txt`);
  fs.writeFileSync(file, `${ARMS[variant]}\nbookId ${book.bookId}\nרעיון הסיפור: ${CHILD.storyIdea}\n\n${text}\n`, 'utf8');
  console.log(`\nנשמר: ${file}`);
  return m;
}

// Merges rather than overwrites, so running one arm does not erase the other.
function rememberArm(variant, bookId) {
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, 'bookids.json');
  let ids = {};
  try { ids = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first write */ }
  ids[variant] = bookId;
  fs.writeFileSync(file, JSON.stringify(ids, null, 2));
}

async function plan(only) {
  const variants = only ? [only] : ['narrow', 'wide'];
  const ids = {};
  for (const v of variants) {
    const bookId = await createBook(v);
    // Recorded the moment the book exists, not at the end of the loop: a run of
    // one arm, or a run that dies halfway, must still leave the arm of every
    // book it created on disk. That gap is what let the wide book be replanned
    // as narrow.
    rememberArm(v, bookId);
    await seedAll(bookId);
    console.log('כל 13 משבצות האיור מולאו בזמני — הסיפור ייכתב, ואף איור לא ייוצר');
    const t0 = Date.now();
    const gen = await api('POST', `/api/books/${bookId}/generate-full`, { law4Variant: v });
    if (!gen.ok) throw new Error(`generate-full failed: ${JSON.stringify(gen.json)}`);
    const book = await waitForStory(bookId, t0);
    printPlan({ ...book, bookId }, v);
    ids[v] = bookId;
  }
  console.log('\n──────────────────────────────────────────────────────────────');
  for (const [v, id] of Object.entries(ids)) console.log(`${v.padEnd(7)} ${id}`);
  console.log('לא שולם על אף איור. הצעד הבא טעון אישור.');
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'bookids.json'), JSON.stringify(ids, null, 2));
}

// Rewrite the story only, on the same book — no illustration can be generated,
// because every slot is still full. For a second opinion on the same arm.
async function replan(bookId, variant) {
  const r0 = await api('GET', `/api/books/${bookId}`);
  if (!r0.json.book) throw new Error('book not found');
  await seedAll(bookId);
  const { error } = await supa.from('books').update({ generated_book: null }).eq('book_id', bookId);
  if (error) throw new Error(error.message);
  const t0 = Date.now();
  await api('POST', `/api/books/${bookId}/generate-full`, { law4Variant: variant });
  const book = await waitForStory(bookId, t0);
  printPlan({ ...book, bookId }, variant);
}

// Exactly ONE illustration: the cover, which is the first one the pipeline makes.
async function cover(bookId, variant) {
  const r0 = await api('GET', `/api/books/${bookId}`);
  const b0 = r0.json.book;
  if (!b0) throw new Error('book not found');
  if (!b0.generatedBook?.pages?.length) throw new Error('no story yet — run plan first');
  const filled = (b0.fullImages || []).filter(Boolean).length;
  if (filled !== 12) throw new Error(`${12 - filled} page slot(s) are empty — they would be generated too. Re-seed first.`);

  const { error } = await supa.from('books').update({ cover_image: null }).eq('book_id', bookId);
  if (error) throw new Error(error.message);
  console.log('משבצת הכריכה רוקנה — 12 עמודי הסיפור עדיין מלאים, ולכן ייוצר איור אחד בלבד');

  const t0 = Date.now();
  await api('POST', `/api/books/${bookId}/generate-full`, { law4Variant: variant });
  for (let i = 0; i < 90; i++) {
    await sleep(4000);
    const r = await api('GET', `/api/books/${bookId}`);
    if (r.json.book?.coverImage) {
      console.log(`איור אחד נוצר +${Math.round((Date.now() - t0) / 1000)}s`);
      await saveAndMeasure(bookId, 'cover', r.json.book.coverImage);
      return;
    }
  }
  console.log('האיור לא הגיע בזמן — בדקי את לוג השרת');
}

// The remaining twelve, after the owner has looked at the first one.
async function rest(bookId, variant) {
  const r0 = await api('GET', `/api/books/${bookId}`);
  const cur = r0.json.book?.fullImages || [];
  const cleared = cur.map(v => (v === PLACEHOLDER ? '' : v));
  console.log(`${cleared.filter(v => !v).length} משבצות ייוצרו`);
  const { error } = await supa.from('books').update({ full_images: cleared }).eq('book_id', bookId);
  if (error) throw new Error(error.message);
  const t0 = Date.now();
  await api('POST', `/api/books/${bookId}/generate-full`, { law4Variant: variant });
  let last = -1;
  for (let i = 0; i < 300; i++) {
    await sleep(5000);
    const r = await api('GET', `/api/books/${bookId}`);
    const done = (r.json.book?.fullImages || []).filter(Boolean).length;
    if (done !== last) { console.log(`  +${Math.round((Date.now() - t0) / 1000)}s  ${done}/12`); last = done; }
    if (done === 12) break;
  }
  const r = await api('GET', `/api/books/${bookId}`);
  const imgs = r.json.book?.fullImages || [];
  for (let i = 0; i < imgs.length; i++) if (imgs[i]) await saveAndMeasure(bookId, `page-${i}`, imgs[i]);
}

// Law 2 is measured on the pixels that came back, never on the request.
async function saveAndMeasure(bookId, name, src) {
  const buf = src.startsWith('data:')
    ? Buffer.from(src.split(',')[1], 'base64')
    : Buffer.from(await (await fetch(src)).arrayBuffer());
  const dir = path.join(OUT, bookId.substring(0, 8));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}.png`);
  fs.writeFileSync(file, buf);
  const meta = await sharp(buf).metadata();
  const stats = await sharp(buf).stats();
  const lum = stats.channels.slice(0, 3).reduce((a, c) => a + c.mean, 0) / 3;
  const exact = meta.width * 3 === meta.height * 2;
  console.log(`${name.padEnd(8)} ${meta.width}×${meta.height} ${exact ? '2:3 מדויק' : 'לא 2:3 — כשל חוק 2'} · בהירות ממוצעת ${lum.toFixed(1)} · ${file}`);
}

// Free: re-print the plan of a book already written, measuring both arms'
// standards against it so the same story can be read under either.
async function show(bookId, variant) {
  const r = await api('GET', `/api/books/${bookId}`);
  printPlan({ ...r.json.book, bookId }, variant);
}

// Free: the story itself, as the owner reads it — title, subtitle, twelve pages,
// and the law-3 record of how it got there. The scene plan answers "is the book
// built right"; this answers "is it a good story", and only her eye does that.
async function storyText(bookId) {
  const r = await api('GET', `/api/books/${bookId}`);
  const s = r.json.book?.generatedBook;
  if (!s?.pages?.length) { console.log('אין סיפור על הספר הזה'); return; }
  const L = [`כותרת: ${s.title}`, `כותרת משנה: ${s.subtitle}`, ''];
  s.pages.forEach((p, i) => L.push(`עמוד ${i} (${String(p.text || '').trim().split(/\s+/).length} מילים)`, String(p.text || '').trim(), ''));
  if (s.law3Record) {
    L.push('— רשומת חוק 3 —',
      `ניסיונות כתיבה: ${s.law3Record.storyAttempts}`,
      `פסק לפני עריכה: ${s.law3Record.preEditVerdict}`,
      `פסק אחרי עריכה: ${s.law3Record.postEditVerdict}`,
      `מה נבחר: ${s.law3Record.ladder}`);
  } else {
    // An older book has no record, and that must not read as "passed".
    L.push('— אין רשומת חוק 3 על הספר הזה. הוא נכתב לפני שהרשומה נוספה, ולכן אין לו פסק שמור. —');
  }
  const text = L.join('\n');
  console.log('\n' + text);
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `story-${bookId.substring(0, 8)}.txt`);
  fs.writeFileSync(file, text + '\n', 'utf8');
  console.log(`\nנשמר: ${file}`);
}

// Free, and nothing is called: write the live writer prompt to a file so the
// law-4 block can be READ before any money is spent on a story that uses it.
async function dryrun() {
  const before = new Set(fs.existsSync(DEBUG) ? fs.readdirSync(DEBUG) : []);
  const bookId = await createBook('narrow');
  for (const v of ['narrow', 'wide']) {
    const res = await api('POST', `/api/books/${bookId}/generate-full`, { dumpPromptsOnly: true, law4Variant: v });
    if (!res.ok) throw new Error(JSON.stringify(res.json));
    await sleep(3000);
  }
  const after = fs.readdirSync(DEBUG).filter(f => !before.has(f));
  if (!after.length) {
    console.log('\nלא נוצר קובץ. השרת צריך לרוץ עם ALLOW_PROMPT_DUMP=true — זה המנעול');
    console.log('שמונע מהדף של הלקוחה לבקש הדפסת פרומפט.');
    return;
  }
  for (const f of after) {
    const p = path.join(DEBUG, f);
    console.log(`\n${p} — ${fs.statSync(p).size} תווים`);
  }
  console.log('\nשתי ההרצות היו יבשות: אף מודל לא נקרא, ולא שולם דבר.');
}

(async () => {
  const [cmd, a, b] = process.argv.slice(2);
  // The arm is never guessed. It used to default to 'narrow' when the id map was
  // missing, and on 2026-12-07 that silently rewrote the WIDE book under the
  // narrow standard — a run of 4 pages in one place passed a gate that allows 3,
  // and the only hint was the word "narrow" in the output filename. An
  // experiment whose arm can be chosen by a fallback is not an experiment.
  const variantOf = (id) => {
    if (b === 'narrow' || b === 'wide') return b;
    try {
      const ids = JSON.parse(fs.readFileSync(path.join(OUT, 'bookids.json'), 'utf8'));
      for (const [v, bookId] of Object.entries(ids)) if (bookId === id) return v;
    } catch { /* no map yet — handled below */ }
    throw new Error(`לא ידוע לאיזו זרוע שייך הספר ${id}. הוסף narrow או wide בסוף הפקודה — הכלי לא ינחש זרוע ניסוי.`);
  };
  switch (cmd) {
    case 'dryrun': await dryrun(); break;
    case 'plan':   await plan(a === 'narrow' || a === 'wide' ? a : null); break;
    case 'replan': await replan(a, variantOf(a)); break;
    case 'cover':  await cover(a, variantOf(a)); break;
    case 'rest':   await rest(a, variantOf(a)); break;
    case 'show':   await show(a, variantOf(a)); break;
    case 'text':   await storyText(a); break;
    default:
      console.log('dryrun | plan [narrow|wide] | replan <bookId> | cover <bookId> | rest <bookId> | show <bookId> | text <bookId>');
      process.exit(1);
  }
})().catch(e => { console.error(`\n${e.message}`); process.exit(1); });
