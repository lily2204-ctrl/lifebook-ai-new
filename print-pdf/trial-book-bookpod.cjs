/**
 * Trial book for Bookpod — ORDERABLE geometry, darkest pages, three tones each.
 *
 * Owner instruction 2026-12-14: "הכן ספר ניסיון שאפשר להזמין בבוקפוד (כריכה +
 * עמודים בכפולות הנדרשות): העמודים הכהים ביותר מהספרים שיש, כל אחד מקורי ואחרי
 * גאמה 1.4 ו־1.6. לא להזמין — רק להכין, ולהגיד לי מה העלות."
 *
 * This is the step up from trial-brightness-sheet.cjs, which was explicitly NOT
 * orderable (no cover, page count not a multiple of 4). This one is: a 28-page
 * content PDF (the exact page count of the real product, so the 25₪ price and
 * the 2.24mm spine both match a real book) plus the one-flat-sheet cover
 * [front | spine | back] with the spine computed from the page count — never
 * hard-coded (CLAUDE.md print track rule).
 *
 * Page plan — 1 legend page + 9 dark sources × 3 tones (original, gamma 1.4,
 * gamma 1.6) = 28. The sources are the darkest pages across the books measured
 * with tools/debug/print-brightness.mjs on 2026-12-14, chosen to span the real
 * range: five from the old-engine book 1b0bf073 (book-wide darkness, shadow
 * 54-74%), two night scenes from the current engine (250114df pages 6-7,
 * shadow 49-60%), two mid-dark current pages (411e67a3, shadow 17-20%).
 *
 * COSTS NOTHING TO PREPARE. No model call, no Replicate, no Bookpod — the
 * finished images are read from Storage and curved in memory. Deliberate
 * omission: no Real-ESRGAN upscale, so the sheets are ~137 DPI instead of 300.
 * That softens SHARPNESS, which is not on trial; TONE is. (True 300 DPI would
 * cost ~$0.01/page on Replicate ≈ $0.28 — a non-approved vendor, flagged to
 * the owner, not spent.)
 *
 * ORDERING IT (not done by this script, ever) would cost Bookpod credits:
 * 25₪ for a 28-page 19×28.5 softcover, plus their shipping.
 *
 * Usage:  node --env-file=.env print-pdf/trial-book-bookpod.cjs
 * Output: print-pdf/output/trial-book-content.pdf + trial-book-cover.pdf
 */

const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const { createCanvas, Image } = require('canvas');
const { createClient } = require('@supabase/supabase-js');
const { __test } = require('./print-pdf-generator.cjs');
const { stampPageBoxes } = __test;

const MM_TO_PT = 2.83465;
const BLEED_MM = 3.2, TRIM_W_MM = 190, TRIM_H_MM = 285;
const PAGE_W_PT = (TRIM_W_MM + BLEED_MM * 2) * MM_TO_PT;
const PAGE_H_PT = (TRIM_H_MM + BLEED_MM * 2) * MM_TO_PT;
const PAPER_THICKNESS_MM = 0.16; // Chromo Matte 170g, per Bookpod's table

// The nine darkest sources, measured 2026-12-14 (shadow = % of pixels below
// luma 60 in the original). 'cover' means the book's cover_image column.
const SOURCES = [
  { book: '1b0bf073', page: 8,       note: 'old engine, shadow 74%, mean 45' },
  { book: '1b0bf073', page: 11,      note: 'old engine, shadow 71%, mean 50' },
  { book: '1b0bf073', page: 'cover', note: 'old engine cover, shadow 70%, mean 52' },
  { book: '250114df', page: 6,       note: 'current engine night sky, shadow 60%, mean 61' },
  { book: '1b0bf073', page: 7,       note: 'old engine, shadow 56%, mean 65' },
  { book: '1b0bf073', page: 4,       note: 'old engine, shadow 54%, mean 68' },
  { book: '250114df', page: 7,       note: 'current engine night, shadow 49%, mean 74' },
  { book: '411e67a3', page: 7,       note: 'current engine, shadow 20%, mean 106' },
  { book: '411e67a3', page: 11,      note: 'current engine, shadow 18%, mean 127' },
];

// Labels match the command-line names used everywhere else in this work, so
// the paper in her hand and the measurement log agree about what is what.
const CURVES = [
  ['A  as generated', v => v],
  ['B  gamma 1.4',    v => 255 * Math.pow(v / 255, 1 / 1.4)],
  ['C  gamma 1.6',    v => 255 * Math.pow(v / 255, 1 / 1.6)],
];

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
  return c.toBuffer('image/jpeg', { quality: 0.9 });
}

// Opaque corner label — covers the identical sliver on every variant of the
// same page, so the tone comparison is unaffected. Kept out of the 3.2mm bleed.
function label(doc, txt) {
  doc.save();
  doc.rect(0, 0, 300, 18).fill('#ffffff');
  doc.fillColor('#000000').fontSize(8).font('Helvetica').text(txt, 6, 5, { width: 290, lineBreak: false });
  doc.restore();
}

async function main() {
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

  // Fetch each distinct book once.
  const bookIds = [...new Set(SOURCES.map(s => s.book))];
  const books = {};
  for (const prefix of bookIds) {
    const { data, error } = await sb.from('books')
      .select('book_id,child_name,cover_image,full_images')
      .like('book_id', `${prefix}%`);
    if (error) throw new Error(error.message);
    if (!data.length) throw new Error(`no book matching ${prefix}`);
    books[prefix] = data[0];
  }

  const outDir = path.join(__dirname, 'output');
  fs.mkdirSync(outDir, { recursive: true });

  // ── content PDF ───────────────────────────────────────────────────────────
  const contentPath = path.join(outDir, 'trial-book-content.pdf');
  const doc = new PDFDocument({ size: [PAGE_W_PT, PAGE_H_PT], margin: 0, autoFirstPage: true });
  stampPageBoxes(doc, PAGE_W_PT, PAGE_H_PT); // includes the autoFirstPage page — Bookpod 2026-08-27
  doc.pipe(fs.createWriteStream(contentPath));

  // Page 1 — the legend, in English on purpose: it is a pressman's sheet, not a
  // story page, and English survives any font question.
  doc.fontSize(16).font('Helvetica-Bold').fillColor('#000000')
    .text('PRINT TONE TRIAL — not a story book', 60, 80);
  doc.fontSize(10).font('Helvetica');
  let y = 120;
  const line = (t) => { doc.text(t, 60, y, { width: PAGE_W_PT - 120 }); y = doc.y + 6; };
  line('Each dark page appears three times, in this order:');
  line('A = as generated (digital original)');
  line('B = gamma 1.4 applied to every pixel');
  line('C = gamma 1.6 applied to every pixel');
  line('');
  line('Judge TONE only. These pages are ~137 DPI (no upscale), so they are softer than a production print — do not judge sharpness. The corner label covers the same sliver on all three variants — do not judge composition.');
  line('');
  SOURCES.forEach((s, i) => line(`${i + 1}. book ${s.book} page ${s.page} — ${s.note}`));
  let pageNo = 1;

  for (const s of SOURCES) {
    const b = books[s.book];
    const url = s.page === 'cover' ? b.cover_image : b.full_images[s.page];
    if (!url) throw new Error(`book ${s.book} page ${s.page}: no image`);
    const src = Buffer.from(await (await fetch(url)).arrayBuffer());
    for (const [name, fn] of CURVES) {
      doc.addPage({ size: [PAGE_W_PT, PAGE_H_PT], margin: 0 });
      stampPageBoxes(doc, PAGE_W_PT, PAGE_H_PT);
      doc.image(applyCurve(src, lut(fn)), 0, 0, { width: PAGE_W_PT, height: PAGE_H_PT });
      label(doc, `${name}   \u2014   ${s.book} / page ${s.page}`);
      pageNo++;
      console.log(`[trial-book] page ${pageNo}: ${s.book}/${s.page} ${name}`);
    }
  }
  doc.end();
  await new Promise(r => setTimeout(r, 500));
  const pageCount = pageNo; // 1 legend + 27 variants = 28

  // ── cover PDF — one flat sheet [front | spine | back], RTL order ──────────
  // Front carries the darkest cover we have at gamma 1.4, back the same cover
  // as generated: the cover itself is a before/after pair. This also answers
  // the open bug "the cover gets no print-brightness compensation at all" with
  // a physical sample instead of an argument.
  const spineMM = (pageCount / 2) * PAPER_THICKNESS_MM;
  const FLAT_W_PT = (BLEED_MM * 2 + TRIM_W_MM * 2 + spineMM) * MM_TO_PT;
  const FLAT_H_PT = PAGE_H_PT;
  const panelW_PT = (BLEED_MM + TRIM_W_MM) * MM_TO_PT; // front: left edge incl. bleed → spine
  const spine_PT = spineMM * MM_TO_PT;

  const coverSrcUrl = books['1b0bf073'].cover_image;
  const coverSrc = Buffer.from(await (await fetch(coverSrcUrl)).arrayBuffer());

  const coverPath = path.join(outDir, 'trial-book-cover.pdf');
  const cdoc = new PDFDocument({ size: [FLAT_W_PT, FLAT_H_PT], margin: 0, autoFirstPage: true });
  stampPageBoxes(cdoc, FLAT_W_PT, FLAT_H_PT);
  cdoc.pipe(fs.createWriteStream(coverPath));

  // front (LEFT panel — Hebrew binding): gamma 1.4
  cdoc.image(applyCurve(coverSrc, lut(CURVES[1][1])), 0, 0, { width: panelW_PT, height: FLAT_H_PT });
  label(cdoc, `FRONT  B gamma 1.4   \u2014   1b0bf073 cover`);
  // spine: plain white
  cdoc.save().rect(panelW_PT, 0, spine_PT, FLAT_H_PT).fill('#ffffff').restore();
  // back (RIGHT panel): as generated
  cdoc.save();
  cdoc.image(applyCurve(coverSrc, lut(CURVES[0][1])), panelW_PT + spine_PT, 0, { width: panelW_PT, height: FLAT_H_PT });
  cdoc.rect(panelW_PT + spine_PT, 0, 300, 18).fill('#ffffff');
  cdoc.fillColor('#000000').fontSize(8).font('Helvetica')
    .text(`BACK  A as generated   \u2014   1b0bf073 cover`, panelW_PT + spine_PT + 6, 5, { width: 290, lineBreak: false });
  cdoc.restore();
  cdoc.end();
  await new Promise(r => setTimeout(r, 500));

  const cSize = fs.statSync(contentPath).size, vSize = fs.statSync(coverPath).size;
  console.log(`\n[trial-book] content: ${pageCount} pages (multiple of 4: ${pageCount % 4 === 0}) — ${(cSize / 1e6).toFixed(1)}MB`);
  console.log(`[trial-book] ${contentPath}`);
  console.log(`[trial-book] cover: flat sheet ${(BLEED_MM * 2 + TRIM_W_MM * 2 + spineMM).toFixed(2)}×291.40mm, spine ${spineMM.toFixed(2)}mm (${pageCount} pages × ${PAPER_THICKNESS_MM}mm / 2) — ${(vSize / 1e6).toFixed(1)}MB`);
  console.log(`[trial-book] ${coverPath}`);
  console.log(`[trial-book] NOTHING WAS ORDERED and nothing was paid for: no model call, no Replicate, no Bookpod.`);
  console.log(`[trial-book] If ordered later: 25\u20aa (28-page softcover) + Bookpod shipping. Optional 300DPI upscale: ~$0.28 Replicate (not approved, not spent).`);
}

main().catch(e => { console.error(`[trial-book] FAILED \u2014 ${e.message}`); process.exit(1); });
