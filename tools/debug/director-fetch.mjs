#!/usr/bin/env node
// Downloads the CURRENT illustrations of a book into director-test/new-<id8>/.
// Separate from director-apply.mjs because the new pictures have to be pulled
// off Storage before anything regenerates over the same paths, and that happens
// more than once.
//
// Usage: node --env-file=.env tools/debug/director-fetch.mjs <bookId> [suffix]
import { createClient } from '@supabase/supabase-js';
import fs from 'fs'; import path from 'path';

const bookId = process.argv[2];
const suffix = process.argv[3] || '';
if (!bookId) { console.error('usage: director-fetch.mjs <bookId> [suffix]'); process.exit(1); }

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const DIR = `${process.env.HOME}/Documents/lifebook-books/director-test/new-${bookId.slice(0, 8)}`;
fs.mkdirSync(DIR, { recursive: true });

const { data, error } = await sb.from('books')
  .select('cover_image, full_images').eq('book_id', bookId).single();
if (error) { console.error(error.message); process.exit(1); }

const imgs = data.full_images || [];
console.log(`מלאות: ${imgs.filter(Boolean).length}/${imgs.length} עמודים`);
let n = 0;
for (const [name, url] of imgs.map((u, i) => [`page-${i}${suffix}`, u])) {
  if (!url || !/^https?:/.test(url)) { console.log(`  ${name}: ריק`); continue; }
  const r = await fetch(url);
  if (!r.ok) { console.warn(`  ${name}: ${r.status}`); continue; }
  const b = Buffer.from(await r.arrayBuffer());
  fs.writeFileSync(path.join(DIR, `${name}.png`), b);
  n++;
}
console.log(`${n} תמונות נשמרו ב-${DIR}`);
