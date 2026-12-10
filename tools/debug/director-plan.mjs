#!/usr/bin/env node
// Runs the art-director stage on a stored book and PRINTS THE PLAN. It does not
// illustrate anything, does not touch the database, and does not call the image
// model. Owner ruling 2026-12-08: "before the illustrations — show me the
// director's plan for each page, so I can approve the ideas before we pay."
//
// Cost: one text call per attempt, up to two attempts. No image spend at all.
//
// Usage: node --env-file=.env tools/debug/director-plan.mjs <bookId>

import { createClient } from '@supabase/supabase-js';
import OpenAI from 'openai';
import {
  buildDirectorPrompt, parseDirection, measureDirection, applyDirection, formatDirection,
} from '../../director.js';

const bookId = process.argv[2];
if (!bookId) { console.error('usage: director-plan.mjs <bookId>'); process.exit(1); }

const WRITER_MODEL = process.env.WRITER_MODEL || 'gpt-6.2-sol';
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const { data: row, error } = await supabase
  .from('books').select('book_id, child_name, child_gender, child_age, generated_book')
  .eq('book_id', bookId).single();
if (error || !row) { console.error('book not found:', error?.message); process.exit(1); }

const story = row.generated_book;
console.log(`ספר ${bookId} — "${story?.title}" · ${story?.pages?.length} עמודים · ${row.child_name}\n`);

// Same shape as composeImagePrompt in server.js. Imported it is not — it lives
// inside server.js and is not exported — so it is passed in as the callback
// applyDirection takes, which is exactly why that callback exists.
function compose(scene, pageOutfit, hands) {
  let out = String(scene || '').trim();
  if (out && !/[.!?]$/.test(out)) out += '.';
  const outfit = String(pageOutfit || '').trim();
  if (outfit && !out.toLowerCase().includes(outfit.toLowerCase())) out += ` The hero is wearing ${outfit}.`;
  const h = String(hands || '').trim().replace(/^the hero's hands are\s+/i, '').replace(/\.$/, '');
  if (h && !out.toLowerCase().includes(h.toLowerCase())) out += ` The hero's hands are ${h}.`;
  return out;
}

let direction = null, measurement = null, feedback = '';
let inTok = 0, outTok = 0, secs = 0;

for (let attempt = 1; attempt <= 2; attempt++) {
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
  console.log(`ניסיון ${attempt}: ${s}s — נכנס ${u.prompt_tokens} · יצא ${u.completion_tokens}` +
    `${u.completion_tokens_details?.reasoning_tokens ? ` (חשיבה ${u.completion_tokens_details.reasoning_tokens})` : ''}`);

  let data = {};
  try { data = JSON.parse(r.choices?.[0]?.message?.content || '{}'); } catch {}
  direction = parseDirection(data);
  measurement = measureDirection(story, direction);
  if (measurement.blocking) break;

  console.log(`  נכשל: ${measurement.failures.join(' | ')}`);
  feedback = measurement.failures.map(f => `- ${f}`).join('\n');
}

console.log('');
console.log(formatDirection(story, direction, measurement));

// The before/after on the instruction the illustrator actually receives. This is
// the part that costs money next, so it is printed in full rather than summarised.
const { story: directed, restored } = applyDirection(story, direction, { compose, childName: row.child_name });
console.log('\n' + '='.repeat(78));
console.log('הפרומפט שהמאייר יקבל — הישן מול החדש');
console.log('='.repeat(78));
for (let i = 0; i < directed.pages.length; i++) {
  console.log(`\n── עמ' ${i} ──`);
  console.log(`ישן: ${story.pages[i].imagePrompt}`);
  console.log(`חדש: ${directed.pages[i].imagePrompt}`);
}
if (restored.length) console.log(`\nדמויות שהקוד החזיר לעמוד (שמן בטקסט): ${restored.join(', ')}`);

console.log(`\nסה"כ טקסט: ${secs}s · נכנס ${inTok} · יצא ${outTok} טוקנים. אפס הוצאה על איורים.`);
