#!/usr/bin/env node
/**
 * Title ANGLES — the writing proof for the owner's eye (ruling 4, 2026-12-15).
 *
 * Her ruling reversed the title draw: an ANGLE is drawn, not a formula, and the
 * branch stays unmerged until she sees a drawn angle + the title it produced on
 * TWO different story ideas. This is that run.
 *
 * Writing only — zero illustrations, same mechanism as tools/plot-variety.mjs:
 * all 13 image slots are seeded with a placeholder before generate-full is
 * called, so the story step runs and every illustration step finds its slot
 * full. The slot count is verified afterwards, not assumed.
 *
 * What is recorded per book, straight from what the pipeline stored:
 *   · the DRAWN angle  — generatedBook.varietyDraw.titleAngle (dealt by code);
 *   · the writer's ECHO — varietyDraw.echo.titleAngle (proves it read the deal);
 *   · the TITLE the writer crafted — the thing her eye judges.
 *
 * Usage, with the local server on :8080 running THIS branch (feat/title-angles):
 *   node --env-file=.env tools/title-angles-proof.mjs ideas    # free, nothing called
 *   node --env-file=.env tools/title-angles-proof.mjs run      # 2 stories, 0 illustrations
 *   node --env-file=.env tools/title-angles-proof.mjs report   # free, re-reads the two
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import { createClient } from '@supabase/supabase-js';
import { TITLE_ANGLES } from '../variety.js';

const REF  = path.join(os.homedir(), 'Documents', 'lifebook-books', 'pilot-site-samples', 'fictional-reference.png');
const OUT  = path.join(os.homedir(), 'Documents', 'lifebook-books', 'title-angles');
const BASE = process.env.PILOT_BASE || 'http://localhost:8080';
const PLACEHOLDER = 'SEED-PENDING';

const supa = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

// Same fixed child as the plot-variety run — the ideas are the only variable.
const CHILD = {
  childName: 'נועם', childAge: '3', childGender: 'בן',
  language: 'he', illustrationStyle: 'Pixar 3D',
};

// Two ideas, deliberately different in kind: one everyday, one dreamy. Neither
// names a place or a character, so the full skeleton — angle included — is drawn.
const IDEAS = [
  ['balloons', 'בלונים',           'נועם בן 3. הוא ממש אוהב בלונים. שיהיה סיפור כיף.'],
  ['stars',    'חלליות וכוכבים',   'נועם בן 3. הוא ממש אוהב חלליות וכוכבים. שיהיה סיפור כיף.'],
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

async function verifyNoImages(bookId) {
  const { data, error } = await supa.from('books')
    .select('cover_image, full_images').eq('book_id', bookId).single();
  if (error) throw new Error(error.message);
  const slots = [data.cover_image, ...(data.full_images || [])];
  return { pending: slots.filter(v => v === PLACEHOLDER).length, total: slots.length };
}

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
function remember(key, bookId) {
  fs.mkdirSync(OUT, { recursive: true });
  let m = {}; try { m = JSON.parse(fs.readFileSync(idsFile(), 'utf8')); } catch { /* first */ }
  m[key] = { bookId };
  fs.writeFileSync(idsFile(), JSON.stringify(m, null, 2));
}

async function run() {
  let known = {}; try { known = JSON.parse(fs.readFileSync(idsFile(), 'utf8')); } catch { /* first run */ }
  for (const [key, subject, storyIdea] of IDEAS) {
    console.log(`\n── ${key} (${subject})`);
    // Resume: an idea already written is never paid for twice.
    if (known[key]) {
      const r = await api('GET', `/api/books/${known[key].bookId}`);
      if (r.json.book?.generatedBook?.pages?.length) {
        console.log(`  קיים כבר — ${known[key].bookId}. לא נכתב מחדש.`);
        continue;
      }
    }
    const created = await api('POST', '/api/books/create', { ...CHILD, storyIdea, croppedPhoto: refB64() });
    if (!created.ok) throw new Error(`create failed: ${JSON.stringify(created.json)}`);
    const bookId = created.json.bookId;
    remember(key, bookId);
    console.log(`  bookId ${bookId}`);
    await seedAll(bookId);
    const t0 = Date.now();
    const gen = await api('POST', `/api/books/${bookId}/generate-full`, {});
    if (!gen.ok) throw new Error(`generate-full failed: ${JSON.stringify(gen.json)}`);
    const book = await waitForStory(bookId, t0);
    const v = await verifyNoImages(bookId);
    console.log(`  משבצות איור שלא נגעו בהן: ${v.pending}/${v.total}`);
    const title = book?.generatedBook?.title;
    const angle = book?.generatedBook?.varietyDraw?.titleAngle;
    console.log(`  זווית שהוגרלה: ${angle} · כותרת: "${title}"`);
  }
  console.log('\nהכתיבה הסתיימה. לדוח:  node --env-file=.env tools/title-angles-proof.mjs report');
}

async function report() {
  let map; try { map = JSON.parse(fs.readFileSync(idsFile(), 'utf8')); }
  catch { throw new Error(`אין קובץ ספרים ב-${idsFile()} — הריצי קודם run`); }

  const rule = '='.repeat(78);
  const L = [rule,
    `זוויות כותרת — הוכחת כתיבה לעין (פסיקה 4, ${new Date().toISOString().slice(0, 10)})`,
    rule,
    `הילד זהה בשני הספרים: ${CHILD.childName}, גיל ${CHILD.childAge}, ${CHILD.childGender}. אף איור לא נוצר.`,
    'מה שמוצג הגיע מהספר השמור עצמו — לא שוחזר ולא הוקלד מחדש.', ''];

  const angleHe = id => TITLE_ANGLES.find(a => a.id === id)?.he || id || '—';
  const seen = [];
  for (const [key, subject, storyIdea] of IDEAS) {
    const rec = map[key];
    if (!rec) { L.push(`(חסר ספר ל-${key})`); continue; }
    const r = await api('GET', `/api/books/${rec.bookId}`);
    const s = r.json.book?.generatedBook;
    if (!s?.pages?.length) { L.push(`(אין סיפור על ${key} / ${rec.bookId})`); continue; }
    const draw = s.varietyDraw || {};
    const echo = draw.echo || {};
    seen.push({ key, angle: draw.titleAngle });
    L.push('-'.repeat(78));
    L.push(`${subject}  ·  ${rec.bookId.substring(0, 8)}`);
    L.push(`  הרעיון:            ${storyIdea}`);
    L.push(`  הזווית שהוגרלה:    ${draw.titleAngle} — ${angleHe(draw.titleAngle)}`);
    L.push(`  הד הכותב:          ${echo.titleAngle || '— (לא הוחזר)'}${echo.titleAngle === draw.titleAngle ? ' (תואם)' : ''}`);
    L.push(`  הכותרת שנכתבה:     "${s.title}"`);
    L.push(`  כותרת המשנה:       "${s.subtitle}"`);
    L.push('');
  }

  if (seen.length === 2 && seen[0].angle && seen[0].angle === seen[1].angle) {
    L.push('⚠️ שני הספרים קיבלו את אותה זווית — הזיכרון לא מנע זאת. לבדוק לפני הצגה.');
  } else if (seen.length === 2) {
    L.push('שתי הזוויות שונות זו מזו — הזיכרון בין ספרים עבד גם בריצה הזאת.');
  }
  L.push('');
  L.push('ההכרעה אם הכותרות באמת יצאו מהזווית — של העין, לא של הכלי.');

  const text = L.join('\n');
  console.log('\n' + text);
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, 'title-angles-report.txt');
  fs.writeFileSync(file, text + '\n', 'utf8');
  console.log(`\nנשמר: ${file}`);
}

function ideas() {
  console.log('שני רעיונות, שונים במהותם — אף אחד לא קובע מקום או דמות:\n');
  IDEAS.forEach(([k, s, idea], i) => console.log(`${i + 1}. ${idea}   [${k}]`));
  console.log('\nכתיבה בלבד — 13 משבצות האיור ימולאו מראש, ואף איור לא ייוצר.');
  console.log('הפקודה הזאת לא קראה לשום מודל ולא עלתה כלום.');
}

const [cmd] = process.argv.slice(2);
try {
  if (cmd === 'ideas') ideas();
  else if (cmd === 'run') await run();
  else if (cmd === 'report') await report();
  else { console.log('ideas | run | report'); process.exit(1); }
} catch (e) { console.error(`\n${e.message}`); process.exit(1); }
