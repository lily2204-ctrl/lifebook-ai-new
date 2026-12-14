/**
 * Trial brightness sheet — print geometry, paired pages, nothing ordered.
 *
 * Owner instruction 2026-12-14: "להדפסה בלבד ... והכן קובץ הדפסת ניסיון ... כל
 * עמוד כהה פעמיים — מקורי ומובהר — כדי שאבחר מהנייר. לא להזמין, רק להכין את
 * הקובץ."
 *
 * WHY THIS IS A SEPARATE FILE and not a flag inside print-pdf-generator.cjs:
 * the generator builds a 28-page book with a dedication, filler pages, Hebrew
 * text spreads and a closing page, and `fetchBook()` now throws on any
 * non-Hebrew book. None of that furniture is being judged here. The only thing
 * on trial is tone, so this writes the illustration and nothing else, and it
 * cannot regress a real print run because the real print run never calls it.
 *
 * COSTS NOTHING. Three deliberate omissions, each one a saving:
 *   - No Replicate. Real-ESRGAN (~$0.01/page) changes SHARPNESS, not tone, and
 *     tone is the whole question. So the digital 1024×1536 image is placed
 *     directly. Over a 196.4×291.4mm sheet that is ~137 DPI instead of 300 —
 *     visibly softer than a real print, and completely valid for judging how
 *     much lift the paper needs. Do not judge sharpness from this file.
 *   - No model call of any kind. The finished images are read from Storage.
 *   - No Bookpod. This file is never uploaded anywhere by this script.
 *
 * WHY GAMMA AND NOT A BIGGER LINEAR LIFT. `printBrighten()` in the generator is
 * `min(255, v * 1.05)` — a flat multiply. Measured on the pages of this very
 * book (tools/debug/print-brightness.mjs), a flat multiply puts its energy in
 * the wrong half of the range: pushing it from +5% to +25% lifts the mean by
 * ~30 levels but sends 8–36% of the pixels past luminance 250, i.e. clipped to
 * bare paper with the detail gone. A gamma curve reaches a HIGHER mean than
 * linear +5% while leaving the clipped fraction essentially where it was
 * (hundredths of a percent), because it lifts the shadows and leaves the
 * highlights alone. That is the shape the complaint asks for.
 *
 * THE DIGITAL PATH IS NOT TOUCHED. Nothing here writes to the database, to
 * Storage, or to any file the viewer or the digital PDF reads. The curve is
 * applied to a buffer in memory on its way into a PDF in print-pdf/output/.
 *
 * Usage:
 *   node print-pdf/trial-brightness-sheet.cjs <bookId-prefix> [pages] [curves]
 *   node print-pdf/trial-brightness-sheet.cjs 0c297fe6 3,4,8,9,10 none,g1.4
 */

const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const { createCanvas, Image } = require('canvas');
const { createClient } = require('@supabase/supabase-js');
const { __test } = require('./print-pdf-generator.cjs');
const { stampPageBoxes } = __test;

const BLEED_MM = 3.2, TRIM_W_MM = 190, TRIM_H_MM = 285;
const PAGE_W_PT = (TRIM_W_MM + BLEED_MM * 2) * 2.83465;
const PAGE_H_PT = (TRIM_H_MM + BLEED_MM * 2) * 2.83465;

// Named so the label printed on the paper and the argument typed on the command
// line are the same string — otherwise the sheet in her hand and the log that
// produced it can disagree about which page is which.
const CURVES = {
  'none':  { label: 'A  as generated',  fn: v => v },
  'lin5':  { label: 'B  linear +5% (today\u2019s print compensation)', fn: v => Math.min(255, v * 1.05) },
  'g1.2':  { label: 'C  gamma 1.2',     fn: v => 255 * Math.pow(v / 255, 1 / 1.2) },
  'g1.4':  { label: 'D  gamma 1.4',     fn: v => 255 * Math.pow(v / 255, 1 / 1.4) },
  'g1.6':  { label: 'E  gamma 1.6',     fn: v => 255 * Math.pow(v / 255, 1 / 1.6) },
};

// One 256-entry table per curve, built once. Exact, not sampled.
const lut = fn => Uint8ClampedArray.from({ length: 256 }, (_, v) => Math.round(fn(v)));

function applyCurve(buf, table) {
  const img = new Image(); img.src = buf;
  const c = createCanvas(img.width, img.height);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const id = ctx.getImageData(0, 0, img.width, img.height);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = table[d[i]]; d[i + 1] = table[d[i + 1]]; d[i + 2] = table[d[i + 2]];
  }
  ctx.putImageData(id, 0, 0);
  // q90 to match the generator's own embedding quality, so the comparison is
  // of the curve and not of two different compression settings.
  return { buf: c.toBuffer('image/jpeg', { quality: 0.9 }), w: img.width, h: img.height };
}

async function main() {
  const prefix = process.argv[2] || '0c297fe6';
  const pageArg = process.argv[3] || 'all';
  const curveArg = (process.argv[4] || 'none,g1.4').split(',');

  for (const k of curveArg) if (!CURVES[k]) throw new Error(`unknown curve "${k}" — choose from ${Object.keys(CURVES).join(', ')}`);

  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data, error } = await sb.from('books')
    .select('book_id,child_name,illustration_style,cover_image,full_images')
    .like('book_id', `${prefix}%`);
  if (error) throw new Error(error.message);
  if (!data.length) throw new Error(`no book matching ${prefix}`);
  const book = data[0];

  const idx = pageArg === 'all'
    ? book.full_images.map((_, i) => i)
    : pageArg.split(',').map(s => parseInt(s, 10));

  const outDir = path.join(__dirname, 'output');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `trial-brightness-${book.book_id.slice(0, 8)}-${curveArg.join('-')}.pdf`);

  const doc = new PDFDocument({ size: [PAGE_W_PT, PAGE_H_PT], margin: 0, autoFirstPage: true });
  // Called on EVERY page including the one autoFirstPage made on its own —
  // CLAUDE.md, Bookpod 2026-08-27. Without it a validator measures the sheet
  // with the bleed and reports the wrong trim size.
  stampPageBoxes(doc, PAGE_W_PT, PAGE_H_PT);
  doc.pipe(fs.createWriteStream(outPath));

  let first = true, count = 0;
  for (const i of idx) {
    const url = book.full_images[i];
    if (!url) { console.log(`[trial] page ${i}: no image, skipped`); continue; }
    const src = Buffer.from(await (await fetch(url)).arrayBuffer());

    for (const key of curveArg) {
      if (!first) { doc.addPage({ size: [PAGE_W_PT, PAGE_H_PT], margin: 0 }); stampPageBoxes(doc, PAGE_W_PT, PAGE_H_PT); }
      first = false;
      const { buf, w, h } = applyCurve(src, lut(CURVES[key].fn));
      doc.image(buf, 0, 0, { width: PAGE_W_PT, height: PAGE_H_PT });

      // The label has to survive being held in a hand, so it is opaque and sits
      // in the corner rather than in the 3.2mm bleed, which a home printer's own
      // margin would eat. It covers a sliver of the illustration on purpose:
      // this file is for judging TONE, and the pair being compared carries the
      // identical sliver, so the comparison is unaffected. Do not judge
      // composition or a crop from this file.
      const txt = `${CURVES[key].label}   \u2014   page ${i}   \u2014   ${w}\u00d7${h}`;
      doc.save();
      doc.rect(0, 0, 230, 18).fill('#ffffff');
      doc.fillColor('#000000').fontSize(8).font('Helvetica').text(txt, 6, 5, { width: 220, lineBreak: false });
      doc.restore();
      count++;
      console.log(`[trial] page ${i} \u2192 ${CURVES[key].label}`);
    }
  }

  doc.end();
  await new Promise(r => setTimeout(r, 400));
  const size = fs.statSync(outPath).size;
  console.log(`\n[trial] ${count} sheets \u2014 ${(size / 1e6).toFixed(1)}MB`);
  console.log(`[trial] ${outPath}`);
  // Said out loud because a trial sheet is one page-count rule away from being
  // mistaken for something orderable, and it is not: no cover, no 28-page
  // multiple of 4, no 300 DPI. It is a tone sample.
  console.log(`[trial] NOT an orderable file: ${count} sheets (print needs a multiple of 4), no cover, ~137 DPI.`);
  console.log(`[trial] Nothing was paid for: no Replicate, no model call, no Bookpod.`);
}

main().catch(e => { console.error(`[trial] FAILED \u2014 ${e.message}`); process.exit(1); });
