// The last check before the merge — owner ruling 2026-12-09.
//
// One brand-new book, from click to finished book, through every layer at once:
// the skeleton draw, law 4, law 3 with its ladder, the art director, the style
// rule, the cover rule, and the fixed outfits for secondary characters. The
// book is deliberately unlike everything tested so far — a GIRL, age 5, a
// NON-Pixar style, and a story idea so thin it says almost nothing — because a
// pipeline that only works on the material it was tuned on has not been tested.
//
// Fictional photo only. It is generated once and kept on disk; no real child.
//
// Two stages, and the first one is free of illustration cost by construction:
//
//   photo    one image call (~$0.05) — the fictional girl. Run once.
//   plan     creates the book and runs generate-full with stopBeforeImages.
//            Story, law 3 ladder, director, both plans — zero illustrations.
//   text     re-print the story, free
//   draw     re-POST generate-full WITHOUT the flag. ~13 illustrations, ~$0.70.
//            Times the whole thing from the plan click to the finished book.
//
// `plan` needs the server started with ALLOW_PLAN_STOP=true, otherwise the gate
// is off and the run would illustrate. The tool checks the flag was honoured
// and says so loudly rather than discovering it after the money is gone.
//
// Usage, with the local server on :8080
//   node --env-file=.env tools/debug/final-check.mjs photo
//   node --env-file=.env tools/debug/final-check.mjs plan
//   node --env-file=.env tools/debug/final-check.mjs text [bookId]
//   node --env-file=.env tools/debug/final-check.mjs draw [bookId]
import fs from "fs";
import path from "path";
import os from "os";
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";

const OUT = path.join(os.homedir(), "Documents", "lifebook-books", "final-check");
const REF = path.join(OUT, "fictional-girl-5.png");
const IDS = path.join(OUT, "bookid.json");
const BASE = process.env.PILOT_BASE || "http://localhost:8080";
fs.mkdirSync(OUT, { recursive: true });

// The book under test. Thin on purpose: no place, no event, no companion, no
// plot — everything the pipeline is supposed to invent is left for it to
// invent, and nothing it could lean on is handed to it.
const CHILD = {
  childName: "מאיה",
  childAge: "5",
  childGender: "בת",
  language: "he",
  illustrationStyle: "Soft Storybook",
  storyIdea: "מאיה בת 5. היא אוהבת לצייר.",
};

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const secs = t0 => Math.round((Date.now() - t0) / 1000);

async function api(method, url, body) {
  const res = await fetch(`${BASE}${url}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { ok: res.ok, status: res.status, json };
}

const rememberId = id => fs.writeFileSync(IDS, JSON.stringify({ bookId: id, ...CHILD }, null, 2));
const recallId = () => {
  const given = process.argv[3];
  if (given) return given;
  try { return JSON.parse(fs.readFileSync(IDS, "utf8")).bookId; } catch { throw new Error("no bookId on disk — run `plan` first, or pass one"); }
};

// ── photo ───────────────────────────────────────────────────────────────────
// Same framing as the fictional boy used in every earlier pilot: plain
// background, head and shoulders, neutral expression, nothing in the hands.
// A reference photo that already tells a story contaminates the test.
async function photo() {
  if (fs.existsSync(REF)) { console.log(`כבר קיימת: ${REF} — לא מייצר שוב`); return; }
  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const r = await openai.images.generate({
    model: process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-sunburst",
    prompt: "A plain, neutral passport-style photograph of a fictional 5-year-old girl, " +
      "head and shoulders, facing the camera, calm neutral expression, straight shoulder-length " +
      "light brown hair, green eyes, fair skin with a few freckles across the nose, " +
      "plain light blue t-shirt, flat even studio lighting, plain light grey background, " +
      "nothing in her hands, no props, no text.",
    size: "1024x1024",
  });
  fs.writeFileSync(REF, Buffer.from(r.data[0].b64_json, "base64"));
  const u = r.usage || {};
  console.log(`נוצרה תמונת בדיה: ${REF}`);
  console.log(`טוקנים: ${JSON.stringify(u)}`);
}

// ── plan ────────────────────────────────────────────────────────────────────
async function plan() {
  if (!fs.existsSync(REF)) throw new Error(`אין תמונת בדיה. הרץ קודם: final-check.mjs photo`);
  const croppedPhoto = `data:image/png;base64,${fs.readFileSync(REF).toString("base64")}`;

  const created = await api("POST", "/api/books/create", { ...CHILD, croppedPhoto });
  if (!created.ok) throw new Error(`create failed: ${JSON.stringify(created.json)}`);
  const bookId = created.json.bookId;
  rememberId(bookId);
  console.log(`bookId ${bookId}`);
  console.log(`ילדה, גיל ${CHILD.childAge}, סגנון ${CHILD.illustrationStyle}`);
  console.log(`רעיון: ${CHILD.storyIdea}\n`);

  const t0 = Date.now();
  fs.writeFileSync(path.join(OUT, "t0.json"), JSON.stringify({ bookId, clickedAt: t0 }));
  const gen = await api("POST", `/api/books/${bookId}/generate-full`, {
    stopBeforeImages: true,
    law4Variant: "narrow",   // ignored from age 5 — law4Standard returns the approved standard
  });
  if (!gen.ok) throw new Error(`generate-full failed: ${JSON.stringify(gen.json)}`);

  for (let i = 0; i < 150; i++) {
    await sleep(4000);
    const r = await api("GET", `/api/books/${bookId}`);
    const b = r.json.book;
    const status = b?.generatedBook?.generationStatus;
    if (status === "stopped_before_images") {
      console.log(`\nנעצר לפני האיורים +${secs(t0)}ש — התוכניות מוכנות, לא שולם על אף איור.`);
      return report(b, bookId);
    }
    if ((b?.fullImages || []).some(Boolean) || b?.coverImage) {
      throw new Error("השער לא עבד — נוצר איור. עצור את השרת ובדוק ש-ALLOW_PLAN_STOP=true.");
    }
    if (status === "failed") { console.log(`\nהצינור נכשל +${secs(t0)}ש`); return report(b, bookId); }
  }
  throw new Error("לא הסתיים תוך 10 דקות");
}

function report(book, bookId) {
  const id8 = bookId.slice(0, 8);
  const newest = pat => {
    const d = path.join(process.cwd(), "tools", "debug");
    const f = fs.readdirSync(d).filter(n => n.startsWith(pat)).sort().pop();
    return f ? path.join(d, f) : null;
  };
  const scene = newest(`scene-plan-${id8}-`);
  const dir = newest(`director-plan-${id8}-`);
  console.log(`\nתוכנית הסצנות: ${scene || "לא נכתבה"}`);
  console.log(`תוכנית הבמאי:  ${dir || "לא נכתבה"}`);
  if (scene) console.log(`\n${fs.readFileSync(scene, "utf8")}`);
  if (dir) console.log(`\n${fs.readFileSync(dir, "utf8")}`);
  printText(book);
  return book;
}

function printText(book) {
  const s = book?.generatedBook;
  if (!s?.pages?.length) { console.log("אין סיפור על הספר"); return; }
  console.log(`\n${"=".repeat(78)}\nהטקסט המלא — ${s.title}${s.subtitle ? ` / ${s.subtitle}` : ""}\n${"=".repeat(78)}`);
  s.pages.forEach((p, i) => console.log(`\nעמוד ${i}\n${p.text}`));
  console.log();
}

// ── text ────────────────────────────────────────────────────────────────────
async function text() {
  const bookId = recallId();
  const r = await api("GET", `/api/books/${bookId}`);
  printText(r.json.book);
}

// ── draw ────────────────────────────────────────────────────────────────────
// The same book, the same stored plan, resumed through the real path — the
// second direction of the gate: with the flag the pipeline stops, without it
// the identical input illustrates. The clock runs from the original click.
async function draw() {
  const bookId = recallId();
  const r0 = await api("GET", `/api/books/${bookId}`);
  const b0 = r0.json.book;
  if (!b0?.generatedBook?.pages?.length) throw new Error("אין סיפור — הרץ קודם plan");
  const already = (b0.fullImages || []).filter(Boolean).length + (b0.coverImage ? 1 : 0);
  if (already) throw new Error(`${already} משבצות כבר מלאות — זה לא ספר חדש`);

  let clickedAt = Date.now();
  try {
    const t = JSON.parse(fs.readFileSync(path.join(OUT, "t0.json"), "utf8"));
    if (t.bookId === bookId) clickedAt = t.clickedAt;
  } catch { /* timing from now, and the log will say the plan time is missing */ }

  const t0 = Date.now();
  const gen = await api("POST", `/api/books/${bookId}/generate-full`, {});
  if (!gen.ok) throw new Error(`generate-full failed: ${JSON.stringify(gen.json)}`);
  console.log("מאייר. 13 איורים, ~0.70$.");

  // Three milestones, owner request 2026-12-14: when the parent sees a cover,
  // when she sees two pages, when the book is whole. Each is stamped the moment
  // its condition first becomes true and never overwritten — an end-of-run
  // readback would answer a different question. The parent is watching a
  // loading screen, and what she feels is the FIRST arrival, not an average.
  //
  // Both clocks are printed for each. The illustration clock is what this run
  // measures; the clock from the original click is what she actually waits, and
  // it carries the story and the editor that ran back in `plan`. Printing only
  // the first would quietly halve every number.
  //
  // The poll is 2s rather than 5s because a 5s poll cannot report a milestone
  // more precisely than ±5s, and the cover is expected inside a minute.
  const seen = { cover: null, two: null, done: null };
  const mark = k => { if (seen[k] === null) seen[k] = Date.now(); };
  const both = at => at === null ? "—"
    : `+${Math.round((at - t0) / 1000)}ש מתחילת האיור · +${Math.round((at - clickedAt) / 1000)}ש מהלחיצה`;

  for (let i = 0; i < 450; i++) {
    await sleep(2000);
    const r = await api("GET", `/api/books/${bookId}`);
    const b = r.json.book;
    const n = (b.fullImages || []).filter(Boolean).length;
    if (b.coverImage) mark("cover");
    if (n >= 2) mark("two");
    if (i % 10 === 0) console.log(`  +${secs(t0)}ש — ${b.coverImage ? "שער ✓" : "שער —"} · ${n}/12 עמודים`);
    // The pipeline STOPS here, by design: cover + pages 0 and 1 are drawn, the
    // other ten wait for the webhook. So the end of this stage is the preview,
    // not the book. Waiting for generationStatus="complete" here was wrong — it
    // can never arrive on an unpaid book, and the stage could only ever have
    // ended in the 15-minute timeout with three illustrations already paid for.
    if (seen.cover && seen.two) {
      console.log(`\nהתצוגה המקדימה מוכנה — 3 איורים, ~0.16$.`);
      console.log(`  כריכה:       ${both(seen.cover)}`);
      console.log(`  שני עמודים:  ${both(seen.two)}`);
      console.log(`\nעשרת העמודים הנותרים מחכים לתשלום. להמשיך: final-check.mjs rest`);
      return;
    }
  }
  throw new Error("התצוגה המקדימה לא הסתיימה תוך 15 דקות");
}

// ── rest ────────────────────────────────────────────────────────────────────
// What the webhook does, without the webhook: unlock the book and let
// resumeAfterPayment() draw the ten pages the preview left. Separate from
// `draw` because the product is separate — the parent sees a cover and two
// pages BEFORE she pays and the rest after, and one stage that measured both
// as a single wait would report a number no customer ever experiences.
async function rest() {
  const bookId = recallId();
  const r0 = await api("GET", `/api/books/${bookId}`);
  const b0 = r0.json.book;
  const have = (b0.fullImages || []).filter(Boolean).length;
  if (!b0.coverImage || have < 2) throw new Error(`אין תצוגה מקדימה (שער ${b0.coverImage ? "✓" : "✗"}, ${have} עמודים) — הרץ קודם draw`);
  if (have >= 12) throw new Error("הספר כבר שלם");

  const t0 = Date.now();
  const u = await api("POST", `/api/books/${bookId}/unlock`, {});
  if (!u.ok) throw new Error(`unlock failed: ${JSON.stringify(u.json)}`);
  console.log(`שוחרר. ${12 - have} עמודים נותרו, ~${((12 - have) * 0.055).toFixed(2)}$.`);

  for (let i = 0; i < 450; i++) {
    await sleep(2000);
    const r = await api("GET", `/api/books/${bookId}`);
    const b = r.json.book;
    const n = (b.fullImages || []).filter(Boolean).length;
    const status = b?.generatedBook?.generationStatus;
    if (i % 10 === 0) console.log(`  +${secs(t0)}ש — ${n}/12 עמודים`);
    if (n >= 12 || status === "complete" || status === "failed") {
      console.log(`\nסטטוס: ${status || "—"} · איורים: ${n}/12 + ${b.coverImage ? "שער" : "בלי שער"}`);
      console.log(`ספר מלא: +${secs(t0)}ש מרגע התשלום`);
      return;
    }
  }
  throw new Error("לא הסתיים תוך 15 דקות");
}

const cmd = process.argv[2];
const run = { photo, plan, text, draw, rest }[cmd];
if (!run) { console.error("usage: final-check.mjs photo|plan|text|draw|rest [bookId]"); process.exit(1); }
run().catch(e => { console.error(`\n✗ ${e.message}`); process.exit(1); });
