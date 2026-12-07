#!/usr/bin/env node
'use strict';
/**
 * Test book, stage 1: the two-illustration pilot (owner-approved 2026-12-03).
 *
 * Generates exactly TWO illustrations — the cover and page 0 — through the real
 * shipping pipeline, then stops for the owner's eye before the remaining eleven.
 *
 * How it stops at two without touching the pipeline: generate-full is resume-safe
 * (server.js ~:2522), reading the existing fullImages/coverImage AFTER the story
 * step and skipping every slot already filled. So this seeds pages 1..11 with a
 * placeholder and leaves the cover and page 0 empty. STEP 3+4a then generates the
 * cover and page 0, skips page 1, STEP 4b finds nothing remaining, and the
 * recovery round sees no gaps. No pipeline code is modified or bypassed.
 *
 * Stage 2 (after approval) clears the eleven placeholders and re-runs, which
 * generates exactly those eleven by the same mechanism.
 *
 * Usage:  node --env-file=.env tools/testbook-pilot.cjs stage1
 *         node --env-file=.env tools/testbook-pilot.cjs stage2 <bookId>
 *         node --env-file=.env tools/testbook-pilot.cjs report <bookId>
 */

const fs   = require('fs');
const path = require('path');
const os   = require('os');

const REPO     = path.join(__dirname, '..');
const REF      = path.join(os.homedir(), 'Documents', 'lifebook-books', 'pilot-site-samples', 'fictional-reference.png');
const OUT      = path.join(os.homedir(), 'Documents', 'lifebook-books', 'testbook');
const BASE     = process.env.PILOT_BASE || 'http://localhost:8099';
const PLACEHOLDER = 'SEED-PENDING';

const sharp    = require(path.join(os.homedir(), 'node_modules', 'sharp'));
const { createClient } = require(path.join(REPO, 'node_modules', '@supabase/supabase-js'));
const supa = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

// The fictional child. Never a real customer's photo.
const CHILD = {
  childName:   'איתן',
  childAge:    '4',
  childGender: 'בן',
  language:    'he',
  illustrationStyle: 'Pixar 3D',
  // Covers every setting the owner asked the test book to exercise: open sky by
  // day, night, an interior, a quiet close-up moment, and ONE secondary
  // character who recurs across the pages.
  storyIdea: 'איתן מוצא גור שועלים קטן בשם זהבי, והם נעשים חברים. ביום הם מעיפים עפיפון בשדה פתוח מתחת לשמיים כחולים ורחבים; בלילה הם שוכבים על הגבעה וסופרים כוכבים; ואחר כך הם חוזרים הביתה אל המטבח החם ואופים יחד עוגיות. יש רגע אחד שקט שבו איתן מחזיק את זהבי קרוב אל הפנים ולוחש לו תודה. זהבי השועל מלווה את איתן בכל עמוד ועמוד.',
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

async function fetchImage(src) {
  if (!src) return null;
  if (src.startsWith('data:')) return Buffer.from(src.split(',')[1], 'base64');
  const r = await fetch(src);
  if (!r.ok) throw new Error(`fetch ${src} → ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

// Law 2 + the print-brightness card, measured rather than asserted.
async function measure(buf) {
  const img   = sharp(buf);
  const meta  = await img.metadata();
  const stats = await img.stats();
  const lum = stats.channels.slice(0, 3).reduce((a, c) => a + c.mean, 0) / 3;
  // Shadow mass: share of pixels below luminance 60, via the greyscale histogram.
  const grey = await img.clone().greyscale().raw().toBuffer();
  let dark = 0;
  for (let i = 0; i < grey.length; i++) if (grey[i] < 60) dark++;
  const ratio = meta.width / meta.height;
  return {
    width: meta.width, height: meta.height,
    exact23: meta.width * 3 === meta.height * 2,
    ratio: ratio.toFixed(4),
    meanLuminance: lum.toFixed(1),
    shadowPct: (dark / grey.length * 100).toFixed(1),
  };
}

async function stage1() {
  if (!fs.existsSync(REF)) throw new Error(`reference photo missing: ${REF}`);
  fs.mkdirSync(OUT, { recursive: true });

  const refB64 = `data:image/png;base64,${fs.readFileSync(REF).toString('base64')}`;

  console.log('── creating the book ───────────────────────────────────────────');
  const created = await api('POST', '/api/books/create', { ...CHILD, croppedPhoto: refB64 });
  if (!created.ok) throw new Error(`create failed: ${JSON.stringify(created.json)}`);
  const bookId = created.json.bookId;
  console.log(`bookId ${bookId}`);
  console.log(`child  ${CHILD.childName}, ${CHILD.childAge}, ${CHILD.childGender} · style ${CHILD.illustrationStyle}`);

  // Seed pages 1..11; leave cover and page 0 empty so exactly those two generate.
  const seeded = Array.from({ length: 12 }, (_, i) => (i === 0 ? '' : PLACEHOLDER));
  const { error } = await supa.from('books')
    .update({ full_images: seeded, cover_image: null })
    .eq('book_id', bookId);
  if (error) throw new Error(`seeding failed: ${error.message}`);
  console.log('seeded pages 1-11 — the pipeline will skip them; cover + page 0 left empty');

  console.log('\n── running generate-full (story, then 2 illustrations) ─────────');
  const t0 = Date.now();
  const gen = await api('POST', `/api/books/${bookId}/generate-full`, {});
  if (!gen.ok) throw new Error(`generate-full failed: ${JSON.stringify(gen.json)}`);

  // Poll until both are present, or the pipeline gives up.
  let book, lastNote = '';
  for (let i = 0; i < 150; i++) {
    await sleep(4000);
    const r = await api('GET', `/api/books/${bookId}`);
    book = r.json.book;
    if (!book) continue;
    const note = `story=${book.generatedBook ? 'yes' : 'no'} cover=${book.coverImage ? 'yes' : 'no'} page0=${book.fullImages?.[0] ? 'yes' : 'no'}`;
    if (note !== lastNote) { console.log(`  +${Math.round((Date.now()-t0)/1000)}s  ${note}`); lastNote = note; }
    if (book.coverImage && book.fullImages?.[0]) break;
    const st = book.generatedBook?.generationStatus;
    if (st === 'failed') { console.log(`  pipeline reported FAILED: ${JSON.stringify(book.generatedBook?.failedPages)}`); break; }
  }

  fs.writeFileSync(path.join(OUT, 'bookid.txt'), bookId);
  await report(bookId);
  return bookId;
}

async function stage2(bookId) {
  console.log('── clearing the 11 placeholders and re-running ─────────────────');
  const r0 = await api('GET', `/api/books/${bookId}`);
  const cur = r0.json.book?.fullImages || [];
  const cleared = cur.map(v => (v === PLACEHOLDER ? '' : v));
  const left = cleared.filter(v => !v).length;
  console.log(`${left} empty slot(s) will be generated`);
  const { error } = await supa.from('books').update({ full_images: cleared }).eq('book_id', bookId);
  if (error) throw new Error(error.message);

  const t0 = Date.now();
  await api('POST', `/api/books/${bookId}/generate-full`, {});
  let book, last = -1;
  for (let i = 0; i < 300; i++) {
    await sleep(5000);
    const r = await api('GET', `/api/books/${bookId}`);
    book = r.json.book;
    const done = (book?.fullImages || []).filter(Boolean).length;
    if (done !== last) { console.log(`  +${Math.round((Date.now()-t0)/1000)}s  ${done}/12 pages`); last = done; }
    if (done === 12) break;
    if (book?.generatedBook?.generationStatus === 'failed') { console.log('  pipeline reported FAILED'); break; }
  }
  await report(bookId);
}

// Rewrite the STORY ONLY, on the same book data — no illustration is generated.
// Mechanism: clear generated_book while leaving every image slot filled. STEP 1
// is skipped because characterReference already exists (no vision cost), STEP 2
// re-runs, and every illustration is skipped as already present. Cost ~$0.01.
async function restory(bookId) {
  const r0 = await api('GET', `/api/books/${bookId}`);
  const b0 = r0.json.book;
  if (!b0) throw new Error('book not found');

  const slots = b0.fullImages || [];
  const empty = slots.filter(v => !v).length + (b0.coverImage ? 0 : 1);
  if (empty > 0) throw new Error(`${empty} image slot(s) are empty — a restory would generate them. Seed them first.`);
  console.log('all 13 image slots filled → the rewrite cannot generate an illustration');
  console.log(`characterReference ${b0.characterReference ? 'present → vision step skipped' : 'MISSING → vision will re-run'}`);

  const { error } = await supa.from('books').update({ generated_book: null }).eq('book_id', bookId);
  if (error) throw new Error(error.message);

  const t0 = Date.now();
  await api('POST', `/api/books/${bookId}/generate-full`, {});
  for (let i = 0; i < 90; i++) {
    await sleep(4000);
    const r = await api('GET', `/api/books/${bookId}`);
    if (r.json.book?.generatedBook?.pages?.length) {
      console.log(`story rewritten +${Math.round((Date.now()-t0)/1000)}s`);
      break;
    }
  }
  await audit(bookId);
}

// The three fixes of 2026-12-03, checked on what the writer actually returned.
async function audit(bookId) {
  const r = await api('GET', `/api/books/${bookId}`);
  const story = r.json.book?.generatedBook || {};
  const pages = story.pages || [];

  console.log(`\n── page count ─────────────────────────────────────────────────`);
  console.log(`  pages: ${pages.length}/12 ${pages.length === 12 ? 'OK' : 'SHORT'}`);

  console.log(`\n── FIX 2: one outfit for the whole book ───────────────────────`);
  console.log(`  stored outfit: ${story.outfit ? `"${story.outfit}"` : 'MISSING'}`);
  // The outfit and the hands are now their own fields, spliced into the
  // imagePrompt by composeImagePrompt() in server.js. So the honest measure is
  // the composed prompt (which is what the illustrator receives) plus whether
  // the per-page override fired where the scene demanded it.
  const BED = /\b(in bed|under (a|the|his|her) (blanket|duvet|covers)|asleep|sleeping|falling asleep|tucked in|dreaming)\b/i;
  // \b after "pyjama" would not match "pyjamas" — the optional s is the point.
  const PJ  = /\b(pyjamas?|pajamas?|nightgown|nightie|sleepsuit)\b/i;
  const bedPages = pages.map((p, i) => ({ i, p })).filter(({ p }) => BED.test(`${p.imagePrompt || ''} ${p.text || ''}`));
  pages.forEach((p, i) => {
    const own = p.outfit && p.outfit !== story.outfit;
    console.log(`    page ${i}: ${own ? `OVERRIDE "${p.outfit}"` : 'book outfit'}`);
  });
  console.log(`  bedtime/sleep pages: ${bedPages.length ? bedPages.map(({ i }) => i).join(', ') : 'none'}`);
  bedPages.forEach(({ i, p }) => {
    const ok = PJ.test(`${p.outfit || ''} ${p.imagePrompt || ''}`);
    console.log(`    page ${i}: ${ok ? 'pyjamas OK' : `NO PYJAMAS — wearing "${p.outfit || story.outfit}"`}`);
  });
  // What the illustrator actually receives: does the page's own effective outfit
  // appear in the composed imagePrompt?
  const dressed = pages.filter(p => {
    const o = (p.outfit || story.outfit || '').toLowerCase();
    return o && (p.imagePrompt || '').toLowerCase().includes(o);
  }).length;
  console.log(`  composed imagePrompts stating the outfit: ${dressed}/${pages.length}`);
  const HEB = /[\u0590-\u05FF]/;
  const hebFields = pages.filter(p => HEB.test(`${p.outfit || ''} ${p.hands || ''} ${p.imagePrompt || ''}`)).length
                  + (HEB.test(story.outfit || '') ? 1 : 0);
  console.log(`  Hebrew inside English-only image fields: ${hebFields} (target 0)`);

  console.log(`\n── FIX 3: hands on every page ─────────────────────────────────`);
  const blankHands = pages.map((p, i) => ({ i, h: (p.hands || '').trim() })).filter(x => !x.h);
  console.log(`  hands field filled: ${pages.length - blankHands.length}/${pages.length}` +
              (blankHands.length ? `  — blank on ${blankHands.map(x => x.i).join(', ')}` : ''));
  pages.forEach((p, i) => console.log(`    page ${i}: "${p.hands || ''}"`));
  const ANYHAND = /\b(hand|hands|fingers|palms?)\b/i;
  const inPrompt = pages.filter(p => ANYHAND.test(p.imagePrompt || '')).length;
  console.log(`  hands reach the composed imagePrompt: ${inPrompt}/${pages.length}`);

  console.log(`\n── FIX 1: cover is one moment, hero exactly once ──────────────`);
  const cm = story.coverMoment || '';
  console.log(`  coverMoment: ${cm ? `"${cm}"` : 'MISSING'}`);
  if (cm) {
    const MONTAGE = /\b(montage|collage|vignette|inset|panels?|multiple|several scenes|character sheet|grid)\b/i;
    const heroCount = (cm.match(/\bhero(ine)?\b/gi) || []).length;
    console.log(`  montage words: ${MONTAGE.test(cm) ? `FOUND "${cm.match(MONTAGE)[0]}"` : 'none'}`);
    console.log(`  hero named ${heroCount} time(s) — should describe a single figure`);
  }

  console.log(`\n── law 1.3 still clean? ───────────────────────────────────────`);
  const APPEAR = /\b(curly|wavy|straight hair|hair colou?r|skin tone|blue eyes|brown eyes|dark eyes|green eyes|freckl|dimple|blonde?|brunette|toddler|\d+[- ]year[- ]old|same face|complexion|fair skin|olive skin)\b/i;
  const hitsA = pages.filter(p => APPEAR.test(p.imagePrompt || '')).length + (APPEAR.test(cm) ? 1 : 0);
  console.log(`  appearance words: ${hitsA} (target 0)`);

  console.log(`\n── the twelve imagePrompts ────────────────────────────────────`);
  pages.forEach((p, i) => console.log(`\n[${i}] ${p.imagePrompt}`));
}

async function report(bookId) {
  const r = await api('GET', `/api/books/${bookId}`);
  const book = r.json.book;
  if (!book) throw new Error('book not found');
  fs.mkdirSync(OUT, { recursive: true });

  const story = book.generatedBook || {};
  console.log(`\n── story ──────────────────────────────────────────────────────`);
  console.log(`title    ${story.title || '(none)'}`);
  console.log(`subtitle ${story.subtitle || '(none)'}`);
  console.log(`pages    ${story.pages?.length || 0}`);

  // Law 1.3 and the hands rule, checked on what the writing model actually wrote.
  const APPEAR = /\b(curly|wavy|straight hair|hair colou?r|skin tone|blue eyes|brown eyes|dark eyes|green eyes|freckl|dimple|blonde?|brunette|toddler|\d+[- ]year[- ]old|same face|complexion|fair skin|olive skin)\b/i;
  // The hands check asks the page's OWN `hands` field whether it reached the
  // prompt, instead of hunting for hand-ish verbs. The word list was the wrong
  // instrument: it reported page 5 of the test book as missing because the
  // scene said "carrying the kite and its gathered string" and "carrying" was
  // not on the list. The hands WERE assigned — composeImagePrompt skipped the
  // splice as redundant (the `!out.includes(h)` guard in server.js). Adding
  // "carrying" would only move the next false negative to the next verb nobody
  // thought of; the field is the authority, so the field is the test.
  const handsReached = (p) => {
    const h = String(p.hands || '').trim()
      .replace(/^the hero's hands are\s+/i, '').replace(/\.$/, '').toLowerCase();
    if (!h) return false;                       // nothing was assigned at all
    const t = String(p.imagePrompt || '').toLowerCase();
    return t.includes(h) || /\bthe hero's hands are\b/.test(t);
  };
  console.log(`\n── imagePrompt audit (law 1.3 + the hands rule) ───────────────`);
  let appearHits = 0, handsMissing = [];
  (story.pages || []).forEach((p, i) => {
    const t = p.imagePrompt || '';
    const a = t.match(APPEAR);
    if (a) { appearHits++; console.log(`  page ${i}: APPEARANCE WORD "${a[0]}" → ${t.slice(0,110)}`); }
    if (!handsReached(p)) handsMissing.push(i);
  });
  console.log(`  appearance words: ${appearHits}/${story.pages?.length || 0} pages  (target 0)`);
  console.log(`  hands described : ${(story.pages?.length || 0) - handsMissing.length}/${story.pages?.length || 0} pages` +
              (handsMissing.length ? `  — missing on ${handsMissing.join(', ')}` : '  — all pages'));

  // Measure every illustration that exists: law 2 + brightness.
  console.log(`\n── illustrations: law 2 (exact 2:3) + brightness ──────────────`);
  const refBuf = fs.readFileSync(REF);
  const slots = [['cover', book.coverImage], ...(book.fullImages || []).map((v, i) => [`page-${i}`, v])];
  const sheet = [];
  for (const [label, src] of slots) {
    if (!src || src === PLACEHOLDER) continue;
    const buf = await fetchImage(src);
    const m = await measure(buf);
    const file = path.join(OUT, `${label}.png`);
    fs.writeFileSync(file, buf);
    sheet.push({ label, buf });
    console.log(`  ${label.padEnd(8)} ${m.width}x${m.height}  2:3 ${m.exact23 ? 'PASS' : `FAIL (${m.ratio})`}  ` +
                `luminance ${String(m.meanLuminance).padStart(5)}  shadow<60 ${String(m.shadowPct).padStart(5)}%`);
  }

  if (!sheet.length) { console.log('  (no illustrations yet)'); return; }

  // Comparison sheet: the reference beside every illustration, same height.
  const H = 768, W = 512;
  const cells = [await sharp(refBuf).resize(W, H, { fit: 'cover' }).toBuffer()];
  for (const s of sheet) cells.push(await sharp(s.buf).resize(W, H, { fit: 'contain', background: '#fff' }).toBuffer());
  const sheetPath = path.join(OUT, 'comparison-sheet.png');
  await sharp({ create: { width: W * cells.length, height: H, channels: 3, background: '#fff' } })
    .composite(cells.map((input, i) => ({ input, left: W * i, top: 0 })))
    .png().toFile(sheetPath);
  console.log(`\ncomparison sheet → ${sheetPath}`);
  console.log(`  leftmost cell is the reference photo; then ${sheet.map(s => s.label).join(', ')}`);
  console.log(`\nmeasured cost: ${sheet.length} illustration(s) x $0.055 = $${(sheet.length * 0.055).toFixed(3)}`);
}

(async () => {
  const [cmd, arg] = process.argv.slice(2);
  try {
    if (cmd === 'stage1')       await stage1();
    else if (cmd === 'stage2')  await stage2(arg);
    else if (cmd === 'restory') await restory(arg);
    else if (cmd === 'audit')   await audit(arg);
    else if (cmd === 'report')  await report(arg);
    else { console.error('usage: testbook-pilot.cjs stage1 | restory <bookId> | audit <bookId> | stage2 <bookId> | report <bookId>'); process.exit(1); }
  } catch (e) { console.error(`\nFAILED: ${e.message}`); process.exit(1); }
})();
