// The comparison sheet for the final end-to-end check.
//
// Reference photo beside every illustration, at the same size, so law 1 is
// judged on one surface. Under each illustration: the pixel size that ACTUALLY
// came back, measured from the downloaded bytes, and a 2:3 verdict computed
// from it — law 2 says measure, never trust the request. Plus the camera angle
// the director chose and the markers her eye needs (background life at visible
// size, the imagination page, where the side story closes).
//
// Usage: node --env-file=.env tools/debug/final-sheet.mjs <bookId>
import { createClient } from "@supabase/supabase-js";
import sharp from "/Users/lilybendavid/node_modules/sharp/dist/index.cjs";
import fs from "fs";
import path from "path";

const bookId = process.argv[2];
if (!bookId) { console.error("usage: final-sheet.mjs <bookId>"); process.exit(1); }
const id8 = bookId.slice(0, 8);
const OUT = `${process.env.HOME}/Documents/lifebook-books/final-check`;
fs.mkdirSync(OUT, { recursive: true });

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data: row, error } = await sb.from("books")
  .select("cropped_photo, cover_image, full_images, generated_book, child_name")
  .eq("book_id", bookId).single();
if (error) { console.error(error.message); process.exit(1); }

const grab = async url => Buffer.from(await (await fetch(url)).arrayBuffer());
const refBuf = await grab(row.cropped_photo);
fs.writeFileSync(path.join(OUT, `reference-${id8}.jpg`), refBuf);

const story = row.generated_book;
const dir = story.direction || {};
const items = [{ label: "השער", buf: await grab(row.cover_image), angle: "—", page: null }];
for (let i = 0; i < (row.full_images || []).length; i++) {
  const u = row.full_images[i];
  items.push({ label: `עמוד ${i}`, buf: u ? await grab(u) : null, page: i });
}

// Every size is measured off the bytes that arrived, not off the request.
for (const it of items) {
  if (!it.buf) { it.size = "חסר", it.ok = false; continue; }
  const m = await sharp(it.buf).metadata();
  it.w = m.width; it.h = m.height;
  it.ok = Math.abs(m.width / m.height - 2 / 3) < 0.001;
  it.size = `${m.width}×${m.height}`;
  const p = it.page === null ? null : dir.pages?.[it.page];
  it.angle = p?.angle || "—";
  it.marks = [
    p?.backgroundLife ? (p.backgroundLifeScale === "visible" ? "[גודל שרואים]" : "[פרט קטן]") : "",
    p?.imagination ? "★ דמיון" : "",
    dir.sideStoryEndsOn === it.page ? "★ סוף פיפ" : "",
  ].filter(Boolean).join(" ");
}

const CW = 420, CH = 630, GAP = 12, LBL = 64;
const COLS = 2, PER = 7;
const W = COLS * CW + (COLS + 1) * GAP;

const cell = async buf => sharp(buf).resize(CW, CH, { fit: "contain", background: "#fff" }).png().toBuffer();
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const txt = (lines, w, h) => Buffer.from(
  `<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#fff"/>` +
  lines.map((l, i) =>
    `<text x="${w / 2}" y="${20 + i * 19}" font-family="Helvetica,Arial" font-size="${l.size || 16}" fill="${l.colour || "#111"}" text-anchor="middle">${esc(l.t)}</text>`
  ).join("") + `</svg>`);

const refCell = await cell(refBuf);
let sheet = 0;
for (let start = 0; start < items.length; start += PER) {
  const chunk = items.slice(start, start + PER);
  const RH = CH + LBL + GAP;
  const H = GAP + LBL + chunk.length * RH + GAP;
  const comps = [];
  comps.push({ input: txt([{ t: `${story.title} — ${id8}`, size: 22 }, { t: "הצילום  |  האיור", size: 16, colour: "#555" }], W, LBL), top: GAP, left: 0 });
  chunk.forEach((it, r) => {
    const y = GAP + LBL + r * RH;
    comps.push({ input: refCell, top: y, left: GAP });
    if (it.buf) comps.push({ input: null, top: y, left: GAP * 2 + CW, _buf: it.buf });
    comps.push({
      input: txt([
        { t: `${it.label}  ·  ${it.size}  ${it.ok ? "✓ 2:3 מדוד" : "✗ לא 2:3"}`, size: 17, colour: it.ok ? "#0a7" : "#c00" },
        { t: it.angle, size: 15, colour: "#333" },
        { t: it.marks, size: 14, colour: "#777" },
      ], CW * 2 + GAP, LBL), top: y + CH, left: GAP,
    });
  });
  const resolved = [];
  for (const c of comps) {
    if (c._buf) resolved.push({ input: await cell(c._buf), top: c.top, left: c.left });
    else resolved.push(c);
  }
  const file = path.join(OUT, `sheet-${id8}-${++sheet}.png`);
  await sharp({ create: { width: W, height: H, channels: 3, background: "#fff" } })
    .composite(resolved).png().toFile(file);
  console.log(`${file}  (${W}×${H})`);
}

const bad = items.filter(i => !i.ok);
console.log(`\n${items.length} איורים · 2:3 מדוד: ${items.length - bad.length}/${items.length}${bad.length ? ` · נכשלו: ${bad.map(b => b.label).join(", ")}` : ""}`);
console.log(`זוויות שונות: ${new Set(items.filter(i => i.page !== null).map(i => i.angle)).size}/12`);
