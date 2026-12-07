#!/usr/bin/env node
// Reads every surviving book and runs the law 1.3 filter over every imagePrompt
// that was actually sent. Read-only: no AI call, no DB write, nothing paid.
//
// Hand-written cases prove the rule; real prompts prove the rule against the
// sentences the writing model actually produces, which is where the mother's
// "short dark curls" was found in the first place. Prints every decision so the
// grouping can be checked by eye rather than trusted, and fails loudly on any
// truncation.
//
// Usage: node --env-file=.env tools/dump-filter-on-real-books.mjs

import { createClient } from '@supabase/supabase-js';
import { stripAppearanceWords, findTruncation } from '../law1.js';

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data, error } = await sb.from('books')
  .select('book_id, child_name, generated_book').order('created_at', { ascending: true });
if (error) { console.error(error.message); process.exit(1); }

// Two different numbers, and conflating them would have hidden the fix. The
// prompts stored in the DB are what the OLD filter already produced, so damage
// found in the input is the defect being reported — not something this filter
// did. Only damage present after the new filter and absent before it is a
// failure of the new filter.
let prompts = 0, booksWithPages = 0, stripped = 0, spared = 0;
let brokenOnArrival = 0, brokenByFilter = 0;

for (const b of data) {
  const pages = b.generated_book?.pages;
  if (!pages?.length) continue;
  booksWithPages++;
  const lines = [];
  for (const [i, p] of pages.entries()) {
    const text = String(p.imagePrompt || '');
    if (!text) continue;
    prompts++;
    const before = findTruncation(text);
    const r = stripAppearanceWords(text);
    const after = findTruncation(r.text);
    const isNew = after.length > before.length;
    if (before.length) brokenOnArrival++;
    if (isNew) brokenByFilter++;
    if (r.removed.length) stripped++;
    if (r.spared.length) spared++;
    if (!r.removed.length && !r.spared.length && !before.length && !after.length) continue;
    lines.push(`  עמ' ${String(i).padStart(2)}`);
    for (const x of r.removed) lines.push(`     הוסר  ${x}`);
    for (const x of r.spared) lines.push(`     נשמר  ${x}`);
    if (before.length) {
      lines.push(`     ◀ קטוע כבר במה ששמור במסד (תוצרת המסנן הישן): ${before.join(' | ')}`);
      lines.push(`        ${text}`);
    }
    if (isNew) {
      lines.push(`     ✗✗ המסנן החדש קטע: ${after.join(' | ')}`);
      lines.push(`        ${r.text}`);
    }
    if (r.removed.length) lines.push(`     אחרי : ${r.text}`);
  }
  if (lines.length) {
    console.log(`\n${b.book_id.slice(0, 8)} · ${b.child_name || '—'}`);
    console.log(lines.join('\n'));
  }
}

console.log(`\n${'='.repeat(78)}`);
console.log(`ספרים עם עמודים : ${booksWithPages} · הנחיות איור שנבדקו : ${prompts}`);
console.log(`הנחיות שמהן הוסר מראה של הילד  : ${stripped}`);
console.log(`הנחיות שבהן נשמר מראה של דמות משנה : ${spared}`);
console.log(`קטועות כבר במסד — הנזק של המסנן הישן : ${brokenOnArrival}`);
console.log(brokenByFilter === 0
  ? `✓ המסנן החדש לא קטע אף הנחיה`
  : `✗ המסנן החדש קטע ${brokenByFilter} הנחיות`);
process.exit(brokenByFilter === 0 ? 0 : 1);
