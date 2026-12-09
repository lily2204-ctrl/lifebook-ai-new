// The sheet the owner asked for, 2026-12-08: "אחרי הציור: גיליון — הישן ליד
// החדש, עמוד מול עמוד." Reference photo on the left of every row, so law 1 is
// judged on the same sheet as the art direction, and the returned pixel size
// printed under every new illustration, so law 2 is measured and not trusted.
//
// Old pictures come from disk (director-apply.mjs saved them before the new
// ones overwrote the same Storage paths); new ones from disk too, fetched by
// director-fetch.mjs. Six pages per sheet, so a page is big enough to look at.
//
// Usage: node --env-file=.env tools/debug/sheet-director.mjs <bookId>
import { createClient } from "@supabase/supabase-js";
import sharp from "/Users/lilybendavid/node_modules/sharp/dist/index.cjs";
import fs from "fs"; import path from "path";

const bookId = process.argv[2];
if (!bookId) { console.error("usage: sheet-director.mjs <bookId>"); process.exit(1); }
const id8 = bookId.slice(0, 8);

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const ROOT = `${process.env.HOME}/Documents/lifebook-books/director-test`;
const OLD = path.join(ROOT, `old-${id8}`);
const NEW = path.join(ROOT, `new-${id8}`);

const { data: row } = await sb.from("books").select("cropped_photo, generated_book").eq("book_id", bookId).single();
const ref = Buffer.from(await (await fetch(row.cropped_photo)).arrayBuffer());
const dir = row.generated_book?.direction || {};
const nameHe = dir.sideStory?.nameHe || "";

const CW = 420, CH = 630, GAP = 14, LBL = 34, HDR = 40;
const PER = 6;                               // pages per sheet
const cell = b => sharp(b).resize(CW, CH, { fit: "contain", background: "#fff" }).png().toBuffer();
const txt = (s, w, sz = 18, c = "#111") => Buffer.from(
  `<svg width="${w}" height="${LBL}"><text x="${w / 2}" y="${sz + 6}" font-family="Helvetica" font-size="${sz}" fill="${c}" text-anchor="middle">${s}</text></svg>`);

const pages = (row.generated_book?.pages || []).map((_, i) => i);
const refCell = await cell(ref);
const sheets = [];
let bad2to3 = 0;

for (let s = 0; s * PER < pages.length; s++) {
  const slice = pages.slice(s * PER, s * PER + PER);
  const W = 3 * CW + 4 * GAP;
  const H = GAP + HDR + slice.length * (CH + LBL + GAP) + GAP;
  const comps = [];
  ["הצילום", "לפני — בלי במאי", "אחרי — עם הבמאי"].forEach((h, c) =>
    comps.push({ input: txt(h, CW, 22, "#000"), left: GAP + c * (CW + GAP), top: GAP }));

  for (const [i, p] of slice.entries()) {
    const top = GAP + HDR + i * (CH + LBL + GAP);
    const of = path.join(OLD, `page-${p}.png`);
    const nf = path.join(NEW, `page-${p}.png`);
    if (!fs.existsSync(of) || !fs.existsSync(nf)) { console.warn(`עמוד ${p}: חסרה תמונה, מדולג`); continue; }
    const nb = fs.readFileSync(nf);
    const m = await sharp(nb).metadata();
    const ok23 = m.width * 3 === m.height * 2;
    if (!ok23) bad2to3++;
    comps.push({ input: refCell, left: GAP, top });
    comps.push({ input: await cell(fs.readFileSync(of)), left: GAP + CW + GAP, top });
    comps.push({ input: await cell(nb), left: GAP + 2 * (CW + GAP), top });

    const ang = dir.pages?.[p]?.angleHe || dir.pages?.[p]?.angle || "";
    const scale = dir.pages?.[p]?.backgroundLifeScale;
    const tag = scale === "large" ? "חיים ברקע בגודל שרואים" : scale === "small" ? "פרט קטן ברקע" : "בלי חיים ברקע";
    const marks = [
      dir.pages?.[p]?.imagination ? "★ עמוד דמיון" : "",
      dir.sideStory?.resolvedOnPage === p ? `★ סוף סיפור ${nameHe}` : "",
    ].filter(Boolean).join(" · ");

    comps.push({ input: txt(`עמוד ${p}`, CW, 16, "#888"), left: GAP, top: top + CH });
    comps.push({ input: txt(`עמוד ${p}`, CW, 16, "#888"), left: GAP + CW + GAP, top: top + CH });
    comps.push({ input: txt(`עמוד ${p} · ${m.width}×${m.height} · ${ok23 ? "2:3 ✓" : "2:3 ✗"}`, CW, 16, ok23 ? "#1a6" : "#c00"),
      left: GAP + 2 * (CW + GAP), top: top + CH });

    console.log(`עמוד ${p}: ${m.width}×${m.height} ${ok23 ? "2:3 ✓" : "2:3 ✗"} · ${ang} · ${tag}${marks ? " · " + marks : ""}`);
  }
  const out = path.join(ROOT, `sheet-${id8}-${s + 1}.png`);
  await sharp({ create: { width: W, height: H, channels: 3, background: "#ffffff" } })
    .composite(comps).png().toFile(out);
  sheets.push(out);
  console.log(`  → ${out} ${W}x${H}`);
}

console.log(`\n${sheets.length} גיליונות. חוק 2: ${bad2to3 === 0 ? "כל האיורים 2:3 מדויק ✓" : `${bad2to3} איורים לא 2:3 ✗`}`);
console.log(`דמות הצד: ${nameHe} — ${dir.sideStory?.look || "—"}`);
const imag = (dir.pages || []).map((p, i) => (p.imagination ? i : null)).filter(i => i !== null);
console.log(`עמודי דמיון: ${imag.join(", ") || "—"} · סוף סיפור הצד: עמ' ${dir.sideStory?.resolvedOnPage}`);
