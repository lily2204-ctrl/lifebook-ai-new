// Measures how dark a book's illustrations actually are, and what each candidate
// print-only brightening curve would do to them. Free — reads the finished
// digital images from Storage and does arithmetic. No model call, no Replicate.
//
// The reason this exists as a measurement and not an opinion: the open card in
// CLAUDE.md says the printed books are dark, and the only lever today is
// `printBrighten()` — a flat multiply of 1.05 applied to the illustration and the
// text background inside `generatePrintPDF`, and never to the cover. Before
// proposing a different curve, the curve that exists has to be measured on the
// actual pages, because a flat multiply does its work in the WRONG place:
//
//   v' = min(255, v * 1.05)
//
// A shadow pixel at 45 becomes 47 — two levels, invisible. A highlight at 245
// becomes 255 — clipped, and clipping in print is a flat patch of bare paper
// where there used to be detail. So the current compensation is strongest
// exactly where nothing was wrong and weakest exactly where the complaint is.
//
// A gamma curve is the opposite shape and never clips:
//
//   v' = 255 * (v/255) ^ (1/gamma)
//
// At gamma 1.4 a pixel at 45 rises to about 73 and a pixel at 245 to about 248.
// This script prints both, per page, so the shape of each curve is a number on
// the page rather than a claim in a comment.
//
// Usage:  node tools/debug/print-brightness.mjs <bookId-prefix>

import { createClient } from "@supabase/supabase-js";
import canvasPkg from "canvas";
const { createCanvas, Image } = canvasPkg;

const PREFIX = process.argv[2] || "0c297fe6";

// The threshold the CLAUDE.md card already used when it called these books dark
// ("16–75% of each page is below luminance 60"), kept identical so the numbers
// here can be compared with the numbers there instead of starting a new scale.
const SHADOW = 60;
const CLIP = 250;

// Rec.601 luma — the same weighting a printer's grey conversion uses.
const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

const linear = pct => v => Math.min(255, v * (1 + pct));
const gamma  = g   => v => 255 * Math.pow(v / 255, 1 / g);

const CURVES = [
  ["as generated",   v => v],
  ["linear +5% (today)", linear(0.05)],
  ["linear +25%",    linear(0.25)],
  ["gamma 1.2",      gamma(1.2)],
  ["gamma 1.4",      gamma(1.4)],
  ["gamma 1.6",      gamma(1.6)],
];

// A 256-entry lookup is built once per curve and applied per channel, which is
// both how the real implementation should work and the reason the measurement
// is exact rather than sampled: every pixel goes through the same table.
const lut = fn => Uint8ClampedArray.from({ length: 256 }, (_, v) => Math.round(fn(v)));

function measure(buf, table) {
  const img = new Image(); img.src = buf;
  const c = createCanvas(img.width, img.height);
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, img.width, img.height).data;
  let sum = 0, dark = 0, clipped = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    const y = luma(table[d[i]], table[d[i + 1]], table[d[i + 2]]);
    sum += y;
    if (y < SHADOW) dark++;
    if (y > CLIP) clipped++;
    n++;
  }
  return { mean: sum / n, darkPct: (dark / n) * 100, clipPct: (clipped / n) * 100,
           w: img.width, h: img.height };
}

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data, error } = await sb.from("books")
  .select("book_id,child_name,illustration_style,cover_image,full_images")
  .like("book_id", `${PREFIX}%`);
if (error) throw new Error(error.message);
if (!data.length) throw new Error(`no book matching ${PREFIX}`);
const book = data[0];

const targets = [["cover", book.cover_image],
                 ...book.full_images.map((u, i) => [`page ${i}`, u])];

console.log(`\nספר ${book.book_id}  |  ${book.child_name}  |  ${book.illustration_style}`);
console.log(`סף צל = luma ${SHADOW}, סף גזירה = luma ${CLIP}\n`);

const tables = CURVES.map(([name, fn]) => [name, lut(fn)]);
const rows = [];

for (const [label, url] of targets) {
  if (!url) { console.log(`${label}: (אין תמונה)`); continue; }
  const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
  const per = tables.map(([name, t]) => [name, measure(buf, t)]);
  rows.push([label, per]);
}

// Printed one page per block rather than one wide table, because six curves ×
// three metrics does not fit a terminal line and the point of the report is to
// be read, not to be parsed.
for (const [label, per] of rows) {
  const base = per[0][1];
  console.log(`${label}  (${base.w}×${base.h})`);
  for (const [name, m] of per) {
    console.log(`   ${name.padEnd(22)} ממוצע ${m.mean.toFixed(1).padStart(5)}` +
                `   צל ${m.darkPct.toFixed(1).padStart(5)}%` +
                `   גזירה ${m.clipPct.toFixed(2).padStart(5)}%`);
  }
  console.log("");
}

// The summary line that decides which pages go into a trial file at all: a page
// whose shadow mass is already small has nothing to gain and only highlights to
// lose, so brightening it is a cost with no benefit.
console.log("סיכום — מיון לפי מסת הצל במקור:");
const sorted = [...rows].sort((a, b) => b[1][0][1].darkPct - a[1][0][1].darkPct);
for (const [label, per] of sorted) {
  const o = per[0][1], g14 = per.find(p => p[0] === "gamma 1.4")[1];
  console.log(`   ${label.padEnd(8)} צל ${o.darkPct.toFixed(1).padStart(5)}% → ${g14.darkPct.toFixed(1).padStart(5)}%` +
              `   ממוצע ${o.mean.toFixed(0).padStart(3)} → ${g14.mean.toFixed(0).padStart(3)}`);
}
console.log("");
