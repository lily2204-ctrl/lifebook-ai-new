// The owner's-eye sheet for ONE book — owner request 2026-12-10, item 3:
// "שלח לי גיליון מלא של האיורים והטקסט המלא. אני רוצה לוודא בעין שהאיכות לא
//  נפגעה מכל שינויי המהירות, לפני מיזוג לקוד הראשי."
//
// Two artefacts, because the two laws are judged differently:
//   · law 1 (identity) needs the reference photo and the thirteen illustrations
//     on ONE surface at the same size — thirteen separate files cannot be
//     compared by eye. The reference is repeated at the head of every row, so
//     no row requires scrolling back to it.
//   · law 2 (exact 2:3) is MEASURED, never trusted: the real pixel dimensions
//     of every downloaded image are printed, and a row that is not 2:3 is
//     labelled as a failure on the sheet itself, not in a log.
//
// Plus the full text beside the scene each page was drawn from, and the scene
// overlap between every pair of pages — the number the report-only gate fired
// on for pages 10 and 11.
//
// Free: reads Supabase and the public image URLs. No model call, no money.
//
//   node --env-file=.env tools/debug/sheet-book.mjs 58ed6731
import fs from "fs";
import path from "path";
import os from "os";
import sharp from "/Users/lilybendavid/node_modules/sharp/dist/index.cjs";
import { createClient } from "@supabase/supabase-js";
import { measure as measureLaw3, worstSceneOverlap, splitSentences } from "../../law3.js";

const PREFIX = process.argv[2] || "58ed6731";
const OUT = path.join(os.homedir(), "Documents", "lifebook-books", "quality-check", PREFIX);
fs.mkdirSync(OUT, { recursive: true });

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data: rows } = await sb.from("books")
  .select("book_id, child_name, child_age, child_gender, language, illustration_style, generated_book, cover_image, full_images, cropped_photo, created_at")
  .order("created_at", { ascending: false }).limit(40);
const row = (rows || []).find(r => r.book_id.startsWith(PREFIX));
if (!row) { console.error(`no book starting with ${PREFIX}`); process.exit(1); }

const story = row.generated_book || {};
const pages = story.pages || [];
const lines = [];
const say = s => { console.log(s); lines.push(s); };

const get = async url => {
  if (!url) return null;
  if (String(url).startsWith("data:")) return Buffer.from(String(url).split(",")[1], "base64");
  const r = await fetch(url);
  return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
};

// ── download everything, and MEASURE the pixels that actually came back ─────
const refBuf = await get(row.cropped_photo);
if (refBuf) fs.writeFileSync(path.join(OUT, "reference.png"), refBuf);
const slots = [
  { key: "cover", label: "כריכה", url: row.cover_image },
  ...pages.map((p, i) => ({ key: `page-${i}`, label: `עמוד ${i}`, url: (row.full_images || [])[i] })),
];
for (const s of slots) {
  s.buf = await get(s.url);
  if (!s.buf) { s.dim = null; continue; }
  const md = await sharp(s.buf).metadata();
  s.dim = { w: md.width, h: md.height };
  // Law 2 is measured, never trusted. 1024x1536 is the only passing shape.
  s.law2 = md.width === 1024 && md.height === 1536;
  fs.writeFileSync(path.join(OUT, `${s.key}.png`), s.buf);
}

// ── the sheet: reference | illustration | the scene, one row per image ──────
const CW = 320, CH = 480, GAP = 12, LBL = 30;
const COLS = 2;                                     // reference + illustration
const W = GAP + COLS * (CW + GAP);
const RH = CH + LBL + GAP;
const H = GAP + LBL + slots.length * RH + GAP;

const label = (s, w, size = 17, colour = "#111") => Buffer.from(
  `<svg width="${w}" height="${LBL}"><text x="${w / 2}" y="${size + 5}" font-family="Helvetica,Arial" font-size="${size}" fill="${colour}" text-anchor="middle">${
    String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text></svg>`);
const cell = buf => sharp(buf).resize(CW, CH, { fit: "contain", background: "#ffffff" }).png().toBuffer();
const blank = () => sharp({ create: { width: CW, height: CH, channels: 3, background: "#f2f2f2" } }).png().toBuffer();

const comps = [];
comps.push({ input: label("תמונת ההתייחסות", CW, 19), left: GAP, top: GAP });
comps.push({ input: label(`${row.child_name} · ${PREFIX}`, CW, 19), left: GAP * 2 + CW, top: GAP });
for (let r = 0; r < slots.length; r++) {
  const s = slots[r];
  const top = GAP + LBL + r * RH;
  comps.push({ input: await cell(refBuf || await blank()), left: GAP, top });
  comps.push({ input: label("ההתייחסות", CW, 15, "#666"), left: GAP, top: top + CH });
  comps.push({ input: s.buf ? await cell(s.buf) : await blank(), left: GAP * 2 + CW, top });
  const dim = s.dim ? `${s.dim.w}×${s.dim.h}` : "חסר";
  const verdict = !s.buf ? "אין איור" : (s.law2 ? "2:3 ✓" : "✗ לא 2:3");
  comps.push({
    input: label(`${s.label} · ${dim} · ${verdict}`, CW, 15, s.buf && s.law2 ? "#166534" : "#991b1b"),
    left: GAP * 2 + CW, top: top + CH,
  });
}
const sheetPath = path.join(OUT, `sheet-${PREFIX}.png`);
await sharp({ create: { width: W, height: H, channels: 3, background: "#ffffff" } })
  .composite(comps).png().toFile(sheetPath);

// ── the written report ──────────────────────────────────────────────────────
const m = measureLaw3(story, row.child_name, row.child_gender, row.child_age);
say(`ספר ${row.book_id}`);
say(`${row.child_name} · גיל ${row.child_age} · ${row.child_gender} · ${row.language || "he"} · סגנון ${row.illustration_style || "?"}`);
say(`נוצר ${new Date(row.created_at).toLocaleString("he-IL")}`);
say(`"${story.title || "—"}" · "${story.subtitle || "—"}"`);
say("");

say("── חוק 2: המידות שחזרו באמת, לא מה שהתבקש ──");
const bad2 = slots.filter(s => s.buf && !s.law2);
const missing = slots.filter(s => !s.buf);
slots.forEach(s => say(`  ${s.label.padEnd(9)} ${s.dim ? `${s.dim.w}×${s.dim.h}` : "חסר"}  ${!s.buf ? "✗ אין איור" : s.law2 ? "2:3 ✓" : "✗ לא 2:3"}`));
say(`  ${missing.length === 0 && bad2.length === 0
  ? `✓ כל ${slots.length} האיורים קיימים וכולם 1024×1536 בדיוק`
  : `✗ ${missing.length} חסרים, ${bad2.length} לא במידה`}`);
say("");

say("── חוק 3 על הטקסט שנשלח ללקוח ──");
say(`  ${m.blocking ? "PASS" : `FAIL — ${m.failures.join("; ")}`}`);
if (story.law3Record) say(`  הרשומה על הספר: ${story.law3Record.postEditVerdict} · ${story.law3Record.ladder}`);
say(`  מילים קשות ${m.ageLang.hard.length} · משפטים ארוכים ${m.ageLang.tooLong.length} · ממוצע משפט ${m.ageLang.mean} (מותר ${m.ageLang.limits.mean})`);
say(`  אורך העמודים: ${m.wordCounts.join(", ")} (תקן ${m.range[0]}–${m.range[1]})`);
say("");

// ── the scene-overlap question she asked about by name ──────────────────────
say("── דמיון סצנות בין כל זוג עמודים ──");
say("(השער המדווח רשם שעמודים 10 ו-11 הם 72% אותה סצנה. כאן כל הזוגות, כדי שהמספר יהיה בהקשר.)");
const worst = worstSceneOverlap(pages);
const words = t => new Set(String(t || "").toLowerCase().match(/[a-z]{3,}/g) || []);
const pairs = [];
for (let i = 0; i < pages.length; i++) {
  for (let j = i + 1; j < pages.length; j++) {
    const a = words(pages[i].imagePrompt), b = words(pages[j].imagePrompt);
    const inter = [...a].filter(w => b.has(w)).length;
    const pct = a.size ? Math.round((100 * inter) / Math.min(a.size, b.size)) : 0;
    pairs.push({ i, j, pct, shared: [...a].filter(w => b.has(w)) });
  }
}
pairs.sort((x, y) => y.pct - x.pct);
pairs.slice(0, 6).forEach(p => say(`  עמ' ${p.i} ↔ ${p.j}: ${p.pct}%  (${p.shared.slice(0, 14).join(" ")})`));
say(`  מה שהשער עצמו מדד: ${JSON.stringify(worst)}`);
say("");
say("── העמודים שהשער הצביע עליהם, במלואם ──");
[10, 11].forEach(i => {
  if (!pages[i]) return;
  say(`עמוד ${i}`);
  say(`  טקסט:   ${String(pages[i].text || "").trim()}`);
  say(`  הסצנה:  ${String(pages[i].imagePrompt || "").trim()}`);
  say(`  ידיים:  ${pages[i].hands || "—"}`);
  say("");
});

say("── הטקסט המלא, עמוד מול הסצנה שצוירה ממנה ──");
pages.forEach((p, i) => {
  const s = slots.find(x => x.key === `page-${i}`);
  say(`עמוד ${i}  (${String(p.text || "").trim().split(/\s+/).length} מילים, ${splitSentences(p.text).length} משפטים, ${s?.dim ? `${s.dim.w}×${s.dim.h}` : "אין איור"})`);
  say(`  ${String(p.text || "").trim()}`);
  say(`  סצנה: ${String(p.imagePrompt || "").trim()}`);
  say("");
});
say(`כריכה: ${story.coverMoment || "—"}`);
say(`לבוש:  ${story.outfit || "—"}`);
say("");
say(`הגיליון: ${sheetPath}`);
say(`האיורים בנפרד: ${OUT}`);

fs.writeFileSync(path.join(OUT, `report-${PREFIX}.txt`), lines.join("\n"), "utf8");
console.log(`\nנכתב ל-${path.join(OUT, `report-${PREFIX}.txt`)}`);
