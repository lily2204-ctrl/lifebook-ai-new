// Calibration for the visual-similarity marks — owner item 4, 2026-12-13.
// Free: one download per illustration the first time, cached on disk after that;
// no model call.
//
//   node --env-file=.env tools/debug/imagesim-calibrate.mjs 58ed6731-...
//
// What this answers, and why it is a separate file from the measurement: a
// threshold is only honest if it was chosen against a real complaint. She found
// four groups in book 58ed6731 BY EYE and named them. This prints every one of
// the 78 pairs, ranked, with her four groups marked ◆ — so the question "does
// MARK catch exactly her groups and nothing else" is answered by reading one
// table instead of by trusting a number.
//
// The two failure directions are both printed: a group of hers that this misses
// (the mark is too strict and the gate is decoration) and a pair this marks that
// she did not name (the mark is too loose and the sheet turns into noise she has
// to ignore — which is how a real finding gets dismissed).
import { createClient } from "@supabase/supabase-js";
import fs from "fs";
import path from "path";
import { fingerprint, allPairs, MARK, DARK } from "./_imagesim.mjs";

const bookId = process.argv[2];
if (!bookId) { console.error("usage: imagesim-calibrate.mjs <bookId>"); process.exit(1); }
const id8 = bookId.slice(0, 8);
const CACHE = `${process.env.HOME}/Documents/lifebook-books/imagesim-cache/${id8}`;
fs.mkdirSync(CACHE, { recursive: true });

// Her own four groups from the 2026-12-13 complaint, written down as data so the
// calibration is measured against what she said and not against what I remember
// she said. "c" is the cover.
const HERS = [
  ["c", 8],
  [9, 10, 11],
  [3, 5],
  [0, 2, 6],
];
const herPairs = new Set();
for (const g of HERS)
  for (let i = 0; i < g.length; i++)
    for (let j = i + 1; j < g.length; j++) herPairs.add(`${g[i]}~${g[j]}`);

const grab = async (url, file) => {
  const f = path.join(CACHE, file);
  if (fs.existsSync(f)) return fs.readFileSync(f);
  const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
  fs.writeFileSync(f, buf);
  return buf;
};

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data: row, error } = await sb.from("books")
  .select("cover_image, full_images, generated_book").eq("book_id", bookId).single();
if (error) { console.error(error.message); process.exit(1); }

const items = [];
if (row.cover_image) items.push({ key: "c", label: "שער", buf: await grab(row.cover_image, "cover.jpg") });
for (let i = 0; i < (row.full_images || []).length; i++) {
  if (!row.full_images[i]) continue;
  items.push({ key: i, label: `עמ' ${i}`, buf: await grab(row.full_images[i], `page-${i}.jpg`) });
}
for (const it of items) it.fp = await fingerprint(it.buf);

console.log(`\nספר ${id8} · ${items.length} איורים · ${(items.length * (items.length - 1)) / 2} זוגות`);
console.log(`תקרות: מבנה ≤${MARK.structure} · אור ≤${MARK.tone} · צבע ≥${MARK.palette}% · מסומן ב-${MARK.agree} מתוך 3\n`);

console.log("בהירות לכל איור (לבדיקת הדפסה):");
for (const it of items)
  console.log(`  ${String(it.label).padEnd(7)} בהירות ${String(it.fp.meanLum).padStart(5)} · צל ${String(it.fp.shadowMass).padStart(4)}%${it.fp.isDark ? "  ← כהה" : ""}`);

const pairs = allPairs(items).sort((x, y) => y.z - x.z);
const key = p => `${items[p.i].key}~${items[p.j].key}`;
const isHers = p => herPairs.has(key(p)) || herPairs.has(`${items[p.j].key}~${items[p.i].key}`);

console.log(`\nכל הזוגות, מהדומה לשונה (◆ = זוג שהיא סימנה בעין):`);
for (const p of pairs)
  console.log(
    `  ${isHers(p) ? "◆" : " "} ${p.marked ? "■" : "·"} ${String(items[p.i].label).padEnd(7)}+ ${String(items[p.j].label).padEnd(7)}` +
    ` מבנה ${String(p.structure).padStart(2)}` +
    ` אור ${String(p.tone).padStart(5)}` +
    ` צבע ${String(p.colour).padStart(5)}` +
    `  z=${String(p.z).padStart(5)}σ  (${p.zstructure}/${p.ztone}/${p.zcolour})${p.mirrored ? "  ראי" : ""}`);

const marked = pairs.filter(p => p.marked);
const missed = [...herPairs].filter(k => !marked.some(p => key(p) === k || `${items[p.j].key}~${items[p.i].key}` === k));
const extra = marked.filter(p => !isHers(p));

console.log(`\nסיכום:`);
console.log(`  היא סימנה ${herPairs.size} זוגות · השער מסמן ${marked.length}`);
console.log(`  מזוגותיה לא סומנו: ${missed.length ? missed.join(", ") : "אין"}`);
console.log(`  סומנו מעבר לשלה: ${extra.length ? extra.map(p => `${items[p.i].label}+${items[p.j].label} (${p.z}σ)`).join(", ") : "אין"}`);
console.log(`  דירוג זוגותיה מתוך ${pairs.length}: ${[...herPairs].map(k => {
  const idx = pairs.findIndex(p => key(p) === k || `${items[p.j].key}~${items[p.i].key}` === k);
  return `${k}=#${idx + 1}`;
}).join(" ")}`);
console.log(`  כהים: ${items.filter(i => i.fp.isDark).map(i => i.label).join(", ") || "אין"} (סף: בהירות <${DARK.meanLum} או צל >${DARK.shadowMass}%)`);
