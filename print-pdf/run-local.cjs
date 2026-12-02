#!/usr/bin/env node
/**
 * run-local.cjs — produce the two print files on this machine, for manual
 * upload to Bookpod.
 *
 * The admin station and its approve endpoint are gone (business closed
 * 2026-12-01), so this is the only remaining way to generate a print file.
 * It deliberately stops at the files: it NEVER calls Bookpod, never creates a
 * book record there, and never places an order. Uploading is a human step.
 *
 *   node --env-file=.env print-pdf/run-local.cjs <bookId> [options]
 *
 * Options:
 *   --local-upscale   resample locally instead of calling Replicate.
 *                     No key, no cost, and no new detail — the page reaches
 *                     300 DPI nominally but the picture is merely enlarged.
 *                     Use when there is no REPLICATE_API_TOKEN, or to check
 *                     layout without spending anything.
 *   --pages N         process only the first N story pages (pilot run).
 *   --cover-only      skip the content PDF and rebuild only the cover.
 *                     Needs --page-count, since the spine depends on it.
 *   --page-count N    page count for the spine when using --cover-only.
 *
 * Cost: Replicate Real-ESRGAN only, ~$0.01 per page (~$0.12 for 12 pages).
 * With --local-upscale: $0.00. No OpenAI call is made — the print track makes
 * none at all.
 */

'use strict';

const path = require('path');
const fs   = require('fs');

const VALUE_FLAGS = ['--pages', '--page-count'];
const argv  = process.argv.slice(2);
const flag  = n => argv.includes(n);
const value = (n, d = null) => {
  const i = argv.indexOf(n);
  return i === -1 ? d : argv[i + 1];
};

// Positional = anything that is neither a flag nor a flag's value.
const bookId = argv.find((a, i) => !a.startsWith('--') && !VALUE_FLAGS.includes(argv[i - 1]));

if (!bookId) {
  console.error('usage: node --env-file=.env print-pdf/run-local.cjs <bookId> [--local-upscale] [--pages N] [--cover-only --page-count N]');
  process.exit(1);
}

const localUpscale = flag('--local-upscale');
const coverOnly    = flag('--cover-only');
const pilotPages   = value('--pages') ? Number(value('--pages')) : null;
const pageCountArg = value('--page-count') ? Number(value('--page-count')) : null;

// Set before the generator is required, so its LOCAL_UPSCALE constant sees it.
if (localUpscale) process.env.PRINT_UPSCALE = 'local';

for (const v of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) {
  if (!process.env[v]) { console.error(`missing ${v} — run with: node --env-file=.env ...`); process.exit(1); }
}
if (!localUpscale && !process.env.REPLICATE_API_TOKEN) {
  console.error('no REPLICATE_API_TOKEN. Either set it, or re-run with --local-upscale to resample locally for free.');
  process.exit(1);
}
if (coverOnly && !pageCountArg) {
  console.error('--cover-only needs --page-count N: the spine thickness is computed from the page count and must never be guessed.');
  process.exit(1);
}

const { generatePrintPDF, generateCoverPDF } = require('./print-pdf-generator.cjs');

// The debug folder is reused as a cache keyed only by filename. Anything written
// before the 2026-08-24 switch to 19×28.5 is square and would be reused in
// silence, so say out loud how old this book's cache is and let the operator
// decide. Known square-cache books: 5cde1a83, f79ec765, cd89c3cd.
function warnOnOldCache(id) {
  const dir = path.join(__dirname, 'debug', id);
  if (!fs.existsSync(dir)) return;
  const files = fs.readdirSync(dir).filter(f => f.includes('-wide'));
  if (!files.length) return;
  const newest = Math.max(...files.map(f => fs.statSync(path.join(dir, f)).mtimeMs));
  const CUTOFF = Date.parse('2026-08-24');
  console.log(`[run-local] debug cache: ${files.length} wide file(s), newest ${new Date(newest).toISOString().slice(0, 10)}`);
  if (newest < CUTOFF) {
    console.error(
      `[run-local] STOP — this cache predates the 19×28.5 format (2026-08-24) and is square.\n` +
      `            Reusing it produces a square-sourced file with no warning.\n` +
      `            Delete it first:  rm -rf ${dir}`
    );
    process.exit(2);
  }
}

(async () => {
  const t0 = Date.now();
  console.log(`[run-local] book ${bookId}`);
  console.log(`[run-local] upscaling: ${localUpscale ? 'LOCAL resample — $0.00, no new detail' : 'Replicate Real-ESRGAN — ~$0.01/page'}`);
  warnOnOldCache(bookId);

  let pageCount = pageCountArg;

  if (!coverOnly) {
    const opts = {};
    if (pilotPages) opts.pilotPages = pilotPages;
    const content = await generatePrintPDF(bookId, opts);
    pageCount = content.pages ?? pageCount;
    console.log(`\n[run-local] content PDF → ${content.outputPath}`);
    console.log(`[run-local] ${content.pages} pages, $${(content.costEstimate || 0).toFixed(2)}, ${content.totalSeconds}s`);
  }

  // The spine is (pageCount / 2) × paper thickness. It is passed, never
  // hard-coded — a wrong page count prints a cover that does not fit the block.
  const cover = await generateCoverPDF(bookId, { pageCount });
  console.log(`\n[run-local] cover PDF → ${cover.outputPath}`);
  console.log(`[run-local] ${cover.fileSizeMB}MB, spine from pageCount=${pageCount}`);

  console.log(`\n[run-local] done in ${((Date.now() - t0) / 1000).toFixed(1)}s. Upload both files to Bookpod by hand — nothing was sent anywhere.`);
})().catch(e => { console.error(`[run-local] FAILED: ${e.message}`); process.exit(1); });
