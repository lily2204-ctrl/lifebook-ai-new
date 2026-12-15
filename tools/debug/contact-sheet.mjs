// The contact sheet — owner item 4 as rebuilt 2026-12-13, after the pixel
// comparison was measured and refused. Free: sharp only, no model call.
//
//   node --env-file=.env tools/debug/contact-sheet.mjs <bookId>
//
// WHY A SHEET AND NOT A SCORE. The pixel instrument (_imagesim.mjs) was built
// first, as approved, and then measured against the book she stopped on: the
// eight pairs she picked by eye rank #19 #44 #50 #53 #58 #60 #62 #63 out of 78
// — the wrong half. What she saw is not pixel similarity. All four of her groups
// are the same cast in the same configuration doing the same kind of thing, in
// different rooms and different colours. That is a repeat of CONTENT.
//
// Content is declared in words, and every one of those words already exists:
// the deed (writer), the central object, the staging, the hero's pose, the
// camera angle, the light and who is in frame (director), the place. The gates
// count them. What nobody could do until now is see the PICTURE and the WORDS
// at the same time — the report is twelve paragraphs of text, the images are
// thirteen separate files, and the eye cannot hold both.
//
// So this sheet puts them on one surface, and that turns her glance into a
// diagnosis instead of a complaint. Two pages that look alike now fall into one
// of two cases, and the sheet says which:
//
//   · the words are also alike → a GATE missed it. The repetition axes need
//     another column, or a cap needs lowering. Fixable in law4.js / director.js.
//   · the words differ and the pictures do not → the MODEL ignored the
//     declaration. No counting will ever catch that, and no gate should pretend
//     to; it is a prompt problem or a model problem.
//
// It marks, it never blocks — the illustrations are already paid for by the time
// this can run, so there is nothing left to block.
//
// Three things are deliberate:
//   · the thumbnails are SMALL and all on one surface. A repeat is a thing the
//     eye catches in peripheral vision across a grid and misses entirely when
//     flipping between two full-size images.
//   · the words under each picture are the declared values, in the engine's own
//     Hebrew labels, not a paraphrase. If a value is missing it says so rather
//     than leaving a blank, because a blank reads as "nothing to see".
//   · the cover carries its two cover-only declarations — which page it re-uses
//     and from which camera — and the page it points at is marked, so her eye
//     is sent straight to the comparison her 2026-12-13 ruling is about.
import { createClient } from "@supabase/supabase-js";
import sharp from "/Users/lilybendavid/node_modules/sharp/dist/index.cjs";
import fs from "fs";
import path from "path";
import { ANGLES, STAGINGS, POSES, LIGHTS, DARK_LIGHTS } from "../../director.js";
import { DEEDS, COVER_ANGLES } from "../../law4.js";
import { SIDE_ANIMALS, OPENING_PLACES } from "../../variety.js";
import { fingerprint, allPairs, whyHe } from "./_imagesim.mjs";

const bookId = process.argv[2];
if (!bookId) { console.error("usage: contact-sheet.mjs <bookId>"); process.exit(1); }
const id8 = bookId.slice(0, 8);
const OUT = `${process.env.HOME}/Documents/lifebook-books/final-check`;
const CACHE = `${process.env.HOME}/Documents/lifebook-books/imagesim-cache/${id8}`;
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(CACHE, { recursive: true });

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data: row, error } = await sb.from("books")
  .select("cover_image, full_images, generated_book, child_name").eq("book_id", bookId).single();
if (error) { console.error(error.message); process.exit(1); }

const grab = async (url, file) => {
  const f = path.join(CACHE, file);
  if (fs.existsSync(f)) return fs.readFileSync(f);
  const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
  fs.writeFileSync(f, buf);
  return buf;
};

const story = row.generated_book || {};
const dir = story.direction || {};
const cast = story.scenePlan?.cast || [];
const places = story.scenePlan?.places || [];
const castName = id => cast.find(c => c.id === id)?.nameInStory || id;
const placeName = id => dir.placeNamesHe?.[id] || places.find(p => p.id === id)?.name || id || "—";
const sideName = dir.sideStory?.nameHe || dir.sideStory?.name || "סיפור-המשנה";

const coverFrom = story.coverFromPage;
const coverAngle = String(story.coverAngle || "").trim().toLowerCase();

// ── owner order 2026-12-15: the sheet carries the words, not only the axes ───
// Two additions, both hers. The page TEXT under each picture — the story line
// the picture must obey, so "the picture ignored the words" is checkable on one
// surface. And the LOTTERY line in the header — which animal and which name the
// draw gave, and what it stood down on and WHY, verbatim. The stand-down reason
// is printed in full because the 2026-12-15 bug ("ים" found inside "פילים")
// lived exactly in that sentence; a sheet that summarised it would have hidden
// the bug from the one eye that caught it.
const wrapHe = (s, width, maxLines) => {
  const words = String(s || "").split(/\s+/).filter(Boolean);
  const out = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > width && cur) { out.push(cur); cur = w; }
    else cur = next;
  }
  if (cur) out.push(cur);
  if (out.length > maxLines) { out.length = maxLines; out[maxLines - 1] += " …"; }
  return out;
};
const vd = story.varietyDraw || {};
const animalHe = SIDE_ANIMALS.find(a => a.id === vd.sideAnimal)?.he || vd.sideAnimal || "—";
const drawnPlace = vd.openingPlace
  ? (OPENING_PLACES.find(p => p.id === vd.openingPlace)?.he || vd.openingPlace) : null;
const lotteryLine = [
  `הגרלה — חיית הצד: ${animalHe} בשם ${vd.sideAnimalNameHe || "—"}`,
  vd.metName ? `הדמות הנפגשת: ${vd.metName}`
    : (vd.standDown?.metName ? `דמות — ויתור: ${vd.standDown.metName}` : "דמות: —"),
  drawnPlace ? `מקום הפתיחה: ${drawnPlace}`
    : (vd.standDown?.openingPlace ? `מקום — ויתור: ${vd.standDown.openingPlace}` : "מקום: —"),
].join("   ·   ");

// Every cell carries the same declared axes in the same order, so a repeat is
// found by reading DOWN a column rather than across a paragraph.
const cells = [];
if (row.cover_image) cells.push({
  title: "השער",
  buf: await grab(row.cover_image, "cover.jpg"),
  lines: [
    `זווית: ${COVER_ANGLES[coverAngle] || (coverAngle ? `${coverAngle} ← לא ברשימה` : "— חסרה")}`,
    `לקוח מעמ': ${Number.isInteger(coverFrom) ? coverFrom : "— לא הוכרז"}`,
    // The cover has no spot of its own — it re-uses a page's moment, so it
    // stands wherever that page stands. Printed here because that is exactly
    // what the spot cap counts: the cover is the thirteenth picture at a spot,
    // and a sheet that showed the spot of every page but not of the cover would
    // hide the one picture the owner pointed at when she asked for the field.
    `נקודה: ${(Number.isInteger(coverFrom) && story.pages?.[coverFrom]?.spot) || "— חסרה"}${
      Number.isInteger(coverFrom) ? ` (של עמ' ${coverFrom})` : ""}`,
    `הרגע: ${story.coverMoment || "— חסר"}`,
  ],
});
for (let i = 0; i < (row.full_images || []).length; i++) {
  const p = story.pages?.[i] || {};
  const d = dir.pages?.[i] || {};
  const marks = [
    Number.isInteger(coverFrom) && i === coverFrom ? "★ הרגע של השער" : "",
    d.imagination ? "★ דמיון" : "",
    dir.sideStory?.resolvedOnPage === i ? `★ סוף ${sideName}` : "",
    DARK_LIGHTS.has(d.light) ? "⚠ בהירות להדפסה" : "",
  ].filter(Boolean).join("  ");
  cells.push({
    title: `עמ' ${i}${marks ? `   ${marks}` : ""}`,
    buf: row.full_images[i] ? await grab(row.full_images[i], `page-${i}.jpg`) : null,
    lines: [
      `פעולה: ${DEEDS[String(p.deed || "").toLowerCase()] || p.deed || "— חסרה"}`,
      // "the child alone" is a DECLARATION — an empty list the director chose.
      // An absent field is not that, and printing it as if it were would be the
      // blank-reads-as-nothing-to-see failure this sheet exists to avoid.
      `בפריים: ${!d.characters ? "— לא הוכרז" : d.characters.map(castName).join(", ") || "הילד לבדו"}`,
      `תנוחה: ${POSES[d.heroPose] || d.heroPose || "— חסרה"}`,
      `העמדה: ${STAGINGS[d.staging] || d.staging || "— חסרה"}`,
      `חפץ: ${d.mainObject || "— חסר"}`,
      `מקום: ${placeName(p.place)}`,
      // A line of its own and not "place · spot", because this sheet is read
      // DOWN a column: the repeat she found on 0c297fe6 was four pictures at one
      // table inside one yard, and the yard was identical on all four. Only the
      // spot column would have shown it.
      `נקודה: ${p.spot || "— חסרה"}`,
      `זווית: ${ANGLES[d.angle] || d.angle || "— חסרה"}`,
      `אור: ${LIGHTS[d.light] || d.light || "— חסר"}`,
      // The text comes LAST so its varying line-count never shifts the axis rows
      // above it — the sheet is read DOWN a column, and the axes must stay level
      // across cells or the column comparison the sheet exists for is broken.
      ...(p.text
        ? wrapHe(p.text, 44, 3).map((t, k) => (k === 0 ? `טקסט: ${t}` : t))
        : ["טקסט: — חסר"]),
    ],
  });
}

// The pixel instrument still runs. It is expected to be silent — that silence is
// proved earned in imagesim-proof.mjs — but a true duplicate or a mirrored copy
// is a real failure mode and it would be absurd to have the measurement in hand
// and not look.
for (const c of cells) if (c.buf) c.fp = await fingerprint(c.buf);
const withFp = cells.filter(c => c.fp);
const alarms = allPairs(withFp).filter(p => p.marked);

// ── drawing ───────────────────────────────────────────────────────────────────
// Hebrew in SVG text needs no shaping (no cursive joining) and sharp's librsvg
// handles the bidi run, so a plain RTL-anchored <text> renders correctly. Lines
// are kept short rather than wrapped, so there is no line-breaking to get wrong.
const CW = 300, CH = 450, LH = 17, PAD = 10, COLS = 5;
// Sized off the longest cell, not off a guess: the cover and a page declare
// different numbers of lines, so the label block is cut to the larger of the two
// and every cell in the grid keeps the same height. Counted, never hard-coded —
// the spot line was added on 2026-12-14 and a written-in number would have
// clipped it off the bottom of every cell silently.
const LINES = Math.max(...cells.map(c => c.lines.length));
const LBL = 24 + LINES * LH;
const RH = CH + LBL;
const W = COLS * (CW + PAD) + PAD;
const ROWS = Math.ceil(cells.length / COLS);
const HEAD = 96, FOOT = 30 + Math.max(alarms.length, 1) * 20;
const H = HEAD + ROWS * (RH + PAD) + FOOT;

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

// The anchor is "start", not "end", and that is not a typo. Under
// direction="rtl" the START of the line is its RIGHT-hand edge, so "start" is
// what right-aligns Hebrew. Anchored at "end" the whole label hangs off the
// right side of the canvas and only its leftmost glyph survives the crop —
// which is exactly how this rendered the first time, a sheet of pictures with
// one Hebrew letter under each.
const svgText = (w, h, lines, bg = "#ffffff") => Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
  `<rect width="${w}" height="${h}" fill="${bg}"/>` +
  lines.map(l =>
    `<text x="${l.x ?? w - 6}" y="${l.y}" font-family="Arial,Helvetica,sans-serif" font-size="${l.size || 13}"` +
    ` fill="${l.colour || "#222"}" font-weight="${l.bold ? "700" : "400"}"` +
    ` text-anchor="${l.anchor || "start"}" direction="rtl">${esc(l.t)}</text>`).join("") +
  `</svg>`);

const comps = [];
comps.push({
  input: svgText(W, HEAD, [
    { t: `${story.title || "—"}  ·  ${row.child_name || ""}  ·  ${id8}`, y: 28, size: 22, bold: true, x: W / 2, anchor: "middle" },
    { t: `גיליון מגע — התמונה וההצהרה שלה זו לצד זו. חפשי עמודה שחוזרת על עצמה.`, y: 52, size: 14, colour: "#555", x: W / 2, anchor: "middle" },
    { t: lotteryLine, y: 78, size: 14, colour: "#333", x: W / 2, anchor: "middle" },
  ]), top: 0, left: 0,
});

for (const [n, c] of cells.entries()) {
  // The grid runs RIGHT to LEFT: the cover sits top-right and page 0 is next to
  // it on its left. Everything else on this sheet is Hebrew, and a Hebrew eye
  // scanning for a repeated column has to start where the text starts or it is
  // reading the grid against the grain of the labels inside it.
  const col = COLS - 1 - (n % COLS), rowI = Math.floor(n / COLS);
  const x = PAD + col * (CW + PAD), y = HEAD + rowI * (RH + PAD);
  comps.push({
    input: c.buf
      ? await sharp(c.buf).resize(CW, CH, { fit: "contain", background: "#eee" }).png().toBuffer()
      : svgText(CW, CH, [{ t: "חסר איור", y: CH / 2, size: 20, colour: "#c00", x: CW / 2, anchor: "middle" }], "#fdd"),
    top: y, left: x,
  });
  comps.push({
    input: svgText(CW, LBL, [
      { t: c.title, y: 18, size: 15, bold: true },
      ...c.lines.map((t, k) => ({ t: clip(t, 52), y: 38 + k * LH, size: 12, colour: "#333" })),
    ], "#f7f7f7"),
    top: y + CH, left: x,
  });
}

const foot = [{ t: alarms.length
  ? `אזעקת כפילות פיקסלים — ${alarms.length} זוגות:`
  : `אזעקת כפילות פיקסלים: שקטה. אין עותק כפול ואין תמונת ראי בין ${withFp.length} האיורים.`,
  y: 18, size: 14, bold: true, colour: alarms.length ? "#c00" : "#070", x: W - 10 }];
alarms.forEach((p, k) => foot.push({
  t: `${withFp[p.i].title} + ${withFp[p.j].title} — ${whyHe(p)}`,
  y: 38 + k * 20, size: 13, colour: "#c00",
}));
comps.push({ input: svgText(W, FOOT, foot, "#fff"), top: H - FOOT, left: 0 });

const file = path.join(OUT, `contact-${id8}.png`);
await sharp({ create: { width: W, height: H, channels: 3, background: "#ffffff" } })
  .composite(comps).png().toFile(file);

console.log(`${file}  (${W}×${H})`);
console.log(`${cells.length} תאים · ${withFp.length} איורים נמדדו · אזעקות כפילות: ${alarms.length}`);
const dark = cells.filter((c, i) => i > 0 && DARK_LIGHTS.has(dir.pages?.[i - 1]?.light));
console.log(`עמודים כהים לבדיקת הדפסה: ${dark.length ? dark.map(c => c.title.split(" ")[1]).join(", ") : "אין"}`);
