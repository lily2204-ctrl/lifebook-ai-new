#!/usr/bin/env node
// Owner approval 2026-12-08: "מאשרת לחבר ולצייר מחדש את 12 העמודים (~0.65$)".
// Applies the art-director stage to a STORED book and re-illustrates exactly its
// twelve story pages through the live generate-full, which is resume-safe.
//
// Why it does not rebuild the prompt itself: a test that rebuilds the prompt
// proves something about the test. It writes the directed story into the DB,
// nulls the twelve page slots, and lets the real engine fill exactly those —
// the same pattern as tools/debug/style-test.mjs.
//
// Two stages, because the second one spends money:
//   node --env-file=.env tools/debug/director-apply.mjs <bookId>            ← dry run
//   node --env-file=.env tools/debug/director-apply.mjs <bookId> --execute \
//        --direction director-test/direction-<...>.json                     ← spends
//
// --direction is not optional in spirit. The first live run of this script
// (2026-12-08) called the model again on --execute and applied a DIFFERENT plan
// from the one that had just been approved in the dry run: the dry run's side
// character was a cushion-sized cat resolved on page 8, the one that actually
// got drawn was a two-hands kitten resolved on page 11. A dry run whose output
// is not the thing that executes is not a dry run.
//
// The dry run costs one text call (~$0.02) and zero image spend. It downloads
// the CURRENT illustrations to disk first, because the new ones overwrite the
// same Storage paths and the old-beside-new sheet needs them.

import { createClient } from '@supabase/supabase-js';
import OpenAI from 'openai';
import fs from 'fs';
import path from 'path';
import {
  buildDirectorPrompt, parseDirection, measureDirection, applyDirection, formatDirection,
} from '../../director.js';
import { protectAppearance } from '../../law1.js';

const bookId = process.argv[2];
const EXECUTE = process.argv.includes('--execute');
const REUSE = (() => {
  const i = process.argv.indexOf('--direction');
  return i > -1 ? process.argv[i + 1] : null;
})();
if (!bookId) { console.error('usage: director-apply.mjs <bookId> [--execute] [--direction <file.json>]'); process.exit(1); }
if (EXECUTE && !REUSE) {
  console.error('--execute without --direction is refused: it would draw a plan nobody approved.');
  console.error('Run the dry run first, then pass the direction-*.json it wrote.');
  process.exit(1);
}

const WRITER_MODEL = process.env.WRITER_MODEL || 'gpt-6.2-sol';
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const OUT = `${process.env.HOME}/Documents/lifebook-books/director-test`;
const OLD = path.join(OUT, `old-${bookId.slice(0, 8)}`);
fs.mkdirSync(OLD, { recursive: true });

// Byte-for-byte the same shape as composeImagePrompt in server.js:223. It lives
// inside server.js and is not exported, which is exactly why applyDirection
// takes it as a callback.
function compose(scene, pageOutfit, hands) {
  let out = String(scene || '').trim();
  if (out && !/[.!?]$/.test(out)) out += '.';
  const outfit = String(pageOutfit || '').trim();
  if (outfit && !out.toLowerCase().includes(outfit.toLowerCase())) out += ` The hero is wearing ${outfit}.`;
  const h = String(hands || '').trim().replace(/^the hero's hands are\s+/i, '').replace(/\.$/, '');
  if (h && !out.toLowerCase().includes(h.toLowerCase())) out += ` The hero's hands are ${h}.`;
  return out;
}

const { data: row, error } = await supabase
  .from('books').select('book_id, child_name, child_gender, child_age, generated_book, cover_image, full_images')
  .eq('book_id', bookId).single();
if (error || !row) { console.error('book not found:', error?.message); process.exit(1); }

const story = row.generated_book;
const imgs = [...(row.full_images || [])];
console.log(`ספר ${bookId} — "${story?.title}" · ${story?.pages?.length} עמודים · ${row.child_name}`);
console.log(`איורים קיימים: כריכה ${row.cover_image ? 'כן' : 'לא'} · עמודים ${imgs.filter(Boolean).length}/${imgs.length}`);
if (story?.direction) console.log('⚠️  לספר הזה כבר יש direction שמור — הוא יידרס.');

// ── 1. Keep the old pictures before anything can overwrite them ──────────────
fs.writeFileSync(path.join(OLD, 'urls.json'),
  JSON.stringify({ cover: row.cover_image, pages: imgs }, null, 1));
fs.writeFileSync(path.join(OLD, 'story.json'), JSON.stringify(story, null, 1));
let saved = 0;
for (const [name, url] of [['cover', row.cover_image], ...imgs.map((u, i) => [`page-${i}`, u])]) {
  if (!url || !/^https?:/.test(url)) continue;
  const f = path.join(OLD, `${name}.png`);
  if (fs.existsSync(f) && fs.statSync(f).size > 10000) { saved++; continue; }
  const r = await fetch(url);
  if (!r.ok) { console.warn(`  לא הורד ${name}: ${r.status}`); continue; }
  fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  saved++;
}
console.log(`הישן נשמר: ${saved} תמונות ב-${OLD}`);

// ── 2. The director, gated ───────────────────────────────────────────────────
let direction = null, dm = null, feedback = '';
let inTok = 0, outTok = 0, secs = 0;

// A reused plan is still re-measured. The gate is cheap, the stored file could
// have been hand-edited, and a plan that cannot pass must not be drawn.
if (REUSE) {
  const f = path.isAbsolute(REUSE) ? REUSE : path.join(`${process.env.HOME}/Documents/lifebook-books`, REUSE);
  direction = parseDirection(JSON.parse(fs.readFileSync(f, 'utf8')));
  dm = measureDirection(story, direction);
  console.log(`תוכנית נטענה מ-${f} — שער: ${dm.blocking ? 'עובר' : 'נכשל'}`);
  if (!dm.blocking) { console.error(`התוכנית השמורה נכשלת בשער: ${dm.failures.join(' | ')}`); process.exit(2); }
}

for (let attempt = 1; !REUSE && attempt <= 2; attempt++) {
  const prompt = buildDirectorPrompt(story, { childGender: row.child_gender }) +
    (feedback ? `\n\nYOUR PREVIOUS ANSWER FAILED THESE CHECKS. Fix exactly these and return the whole JSON again:\n${feedback}` : '');
  const t0 = Date.now();
  const r = await openai.chat.completions.create({
    model: WRITER_MODEL,
    response_format: { type: 'json_object' },
    messages: [{ role: 'user', content: prompt }],
    max_completion_tokens: 16000,
  });
  const u = r.usage || {};
  const s = Math.round((Date.now() - t0) / 1000);
  inTok += u.prompt_tokens || 0; outTok += u.completion_tokens || 0; secs += s;
  console.log(`ניסיון ${attempt}: ${s}s — נכנס ${u.prompt_tokens} · יצא ${u.completion_tokens}`);
  let data = {};
  try { data = JSON.parse(r.choices?.[0]?.message?.content || '{}'); } catch {}
  direction = parseDirection(data);
  dm = measureDirection(story, direction);
  if (dm.blocking) break;
  console.log(`  נכשל: ${dm.failures.join(' | ')}`);
  feedback = dm.failures.map(f => `- ${f}`).join('\n');
}
if (!dm?.blocking) {
  console.error('\nהבמאי נכשל בשער פעמיים. שום דבר לא נשמר ושום איור לא הוזמן.');
  process.exit(2);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const plan = formatDirection(story, direction, dm);
fs.writeFileSync(path.join(OUT, `direction-${bookId.slice(0, 8)}-${stamp}.json`),
  JSON.stringify({ ...direction, counts: dm.counts }, null, 1));
fs.writeFileSync(path.join(OUT, `plan-${bookId.slice(0, 8)}-${stamp}.txt`), plan, 'utf8');
console.log('\n' + plan);

// ── 3. The prompts the illustrator will actually receive ─────────────────────
const { story: directed, restored } = applyDirection(story, direction, {
  compose, protect: protectAppearance, childName: row.child_name,
});
const next = { ...directed, direction: { ...direction, counts: dm.counts } };

console.log('\n' + '='.repeat(78));
console.log('הפרומפט שהמאייר יקבל — הישן מול החדש');
console.log('='.repeat(78));
for (let i = 0; i < next.pages.length; i++) {
  console.log(`\n── עמ' ${i} ──`);
  console.log(`ישן: ${story.pages[i].imagePrompt}`);
  console.log(`חדש: ${next.pages[i].imagePrompt}`);
}
if (restored.length) console.log(`\nדמויות שהקוד החזיר לעמוד: ${restored.join(', ')}`);

const toClear = next.pages.map((_, i) => i);
console.log('\n' + '='.repeat(78));
console.log(`מה יקרה ב---execute: generated_book יידרס · ${toClear.length} משבצות איור יתאפסו (עמ' ${toClear[0]}-${toClear.at(-1)}) · הכריכה לא נוגעים בה`);
console.log(`עלות משוערת: ${toClear.length} איורים × $0.05 = $${(toClear.length * 0.05).toFixed(2)}`);
console.log(`סה"כ טקסט עד כאן: ${secs}s · נכנס ${inTok} · יצא ${outTok} טוקנים`);
console.log('='.repeat(78));

if (!EXECUTE) {
  console.log('\nהרצה יבשה. לא נכתב דבר למסד ולא הוזמן איור אחד.');
  console.log(`להרצה אמיתית: node --env-file=.env tools/debug/director-apply.mjs ${bookId} --execute`);
  process.exit(0);
}

// ── 4. Execute ───────────────────────────────────────────────────────────────
const e1 = (await supabase.from('books').update({ generated_book: next }).eq('book_id', bookId)).error;
if (e1) { console.error('כתיבת הסיפור נכשלה:', e1.message); process.exit(1); }
console.log('generated_book נשמר עם הפרומפטים החדשים.');

const cleared = imgs.map(() => null);
const e2 = (await supabase.from('books').update({ full_images: cleared }).eq('book_id', bookId)).error;
if (e2) { console.error('איפוס המשבצות נכשל:', e2.message); process.exit(1); }
console.log(`${cleared.length} משבצות אופסו.`);

const r = await fetch(`http://localhost:8080/api/books/${bookId}/generate-full`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
});
console.log(`generate-full → ${r.status}`);
console.log('\nהגלים רצים. המתן, ואז בנה את הגיליון.');
