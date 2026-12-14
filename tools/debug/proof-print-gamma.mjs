// Both-direction proof for the PRINT_GAMMA option (owner ruling 2026-12-14).
// Free: reads one finished page image from Storage, runs the generator's own
// printBrighten() on it, and compares the bytes against a reference
// implementation written independently here. No model call, no Replicate.
//
// Direction OFF (run without PRINT_GAMMA): printBrighten must be byte-identical
//   to the historical linear +5% multiply — proving the default path did not move.
// Direction ON (run with PRINT_GAMMA=1.4): printBrighten must be byte-identical
//   to the gamma LUT — and the measurements must show the shape the owner asked
//   for: shadows lifted, clipping still ~0.
//
// Usage:
//   node --env-file=.env tools/debug/proof-print-gamma.mjs <bookId-prefix> <pageIdx>
//   PRINT_GAMMA=1.4 node --env-file=.env tools/debug/proof-print-gamma.mjs <bookId-prefix> <pageIdx>
import { createClient } from "@supabase/supabase-js";
import { createHash } from "crypto";
import { createRequire } from "module";
import canvasPkg from "canvas";
const { createCanvas, Image } = canvasPkg;

const require = createRequire(import.meta.url);
const { __test } = require("../../print-pdf/print-pdf-generator.cjs");
const { printBrighten } = __test;

const PREFIX = process.argv[2] || "250114df";
const PAGE = Number(process.argv[3] ?? 6);
const MODE = process.env.PRINT_GAMMA ? `gamma ${process.env.PRINT_GAMMA}` : "OFF (default linear +5%)";

// Reference implementation — written here, independently of the generator, so a
// byte-identical result means the generator does exactly what this file claims.
function reference(imgBuffer) {
  const img = new Image(); img.src = imgBuffer;
  const c = createCanvas(img.width, img.height);
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const id = ctx.getImageData(0, 0, img.width, img.height);
  const d = id.data;
  const g = process.env.PRINT_GAMMA ? Number(process.env.PRINT_GAMMA) : null;
  const fn = g ? (v) => Math.round(255 * Math.pow(v / 255, 1 / g))
               : (v) => Math.min(255, v * 1.05);
  const lut = Uint8ClampedArray.from({ length: 256 }, (_, v) => fn(v));
  for (let i = 0; i < d.length; i += 4) {
    d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]];
  }
  ctx.putImageData(id, 0, 0);
  return c.toBuffer("image/jpeg", { quality: 0.9 });
}

function measure(buf) {
  const img = new Image(); img.src = buf;
  const c = createCanvas(img.width, img.height);
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, img.width, img.height).data;
  let sum = 0, dark = 0, clip = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    sum += y; if (y < 60) dark++; if (y > 250) clip++; n++;
  }
  return { mean: sum / n, darkPct: (dark / n) * 100, clipPct: (clip / n) * 100 };
}

const sha = (b) => createHash("sha256").update(b).digest("hex").slice(0, 16);

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data, error } = await sb.from("books")
  .select("book_id, child_name, full_images").like("book_id", `${PREFIX}%`);
if (error) throw new Error(error.message);
if (!data.length) throw new Error(`no book matching ${PREFIX}`);
const url = data[0].full_images[PAGE];
if (!url) throw new Error(`book ${data[0].book_id} has no page ${PAGE}`);
const src = Buffer.from(await (await fetch(url)).arrayBuffer());

const got = printBrighten(src);
const ref = reference(src);

const before = measure(src), after = measure(got);
console.log(`mode: ${MODE}   book ${data[0].book_id.slice(0, 8)} page ${PAGE}`);
console.log(`generator output sha256: ${sha(got)}`);
console.log(`reference output sha256: ${sha(ref)}`);
console.log(`byte-identical: ${got.equals(ref) ? "YES" : "NO — THE GENERATOR DOES NOT MATCH THE CLAIMED CURVE"}`);
console.log(`before: mean ${before.mean.toFixed(1)}  shadow ${before.darkPct.toFixed(1)}%  clip ${before.clipPct.toFixed(2)}%`);
console.log(`after:  mean ${after.mean.toFixed(1)}  shadow ${after.darkPct.toFixed(1)}%  clip ${after.clipPct.toFixed(2)}%`);
if (!got.equals(ref)) process.exit(1);
