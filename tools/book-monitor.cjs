#!/usr/bin/env node
/**
 * book-monitor — the private-mode tracking tool.
 *
 * Supreme illustration law 1.2 (LIFEBOOK_SPEC.md §1א) says a book missing even
 * one illustration is a failed book, and that the failure must be visible to
 * the owner immediately. In private local mode there is no admin station and no
 * paid alerting vendor, so "visible" means two things: the delimited block
 * runBookGeneration writes into the log, and this tool, which reads the state
 * back out of the database and prints it.
 *
 * It only reads. It never generates, never spends, never writes.
 *
 * Usage, from the repo root:
 *   node --env-file=.env tools/book-monitor.cjs              # last 20 books
 *   node --env-file=.env tools/book-monitor.cjs --failed     # failed only
 *   node --env-file=.env tools/book-monitor.cjs --limit 100
 *   node --env-file=.env tools/book-monitor.cjs <bookId>     # one book, detailed
 *
 * The status column is derived, not trusted: a book is counted complete only
 * when the cover and every page image are actually present. generationStatus,
 * when set, is shown next to it — and a disagreement between the two is
 * reported, because that disagreement is itself a bug worth seeing.
 */

const { createClient } = require("@supabase/supabase-js");
// The same gate the pipeline runs at STEP 2b, imported rather than re-typed, so
// what this tool prints is what the engine actually decided. Owner request
// 2026-12-07: surface it here, DISPLAY ONLY — it must not block anything, and
// this tool cannot block anything in any case, because it only reads.
const { scoreImagePrompts } = require("../composition-gate.js");

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY — run with: node --env-file=.env tools/book-monitor.cjs");
  process.exit(1);
}
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const args     = process.argv.slice(2);
const failedOnly = args.includes("--failed");
const limitArg = args.indexOf("--limit");
const limit    = limitArg !== -1 ? Number(args[limitArg + 1]) || 20 : 20;
const oneBook  = args.find(a => !a.startsWith("--") && a !== String(limit));

// What is missing, by the same rule the server uses in missingIllustrations().
function missingOf(row) {
  const pages  = row.generated_book?.pages || [];
  const images = row.full_images || [];
  const out = [];
  if (!row.cover_image) out.push("cover");
  for (let i = 0; i < pages.length; i++) if (!images[i]) out.push(String(i));
  if (!pages.length) out.push("story");
  return out;
}

function shortDate(iso) {
  return iso ? String(iso).replace("T", " ").substring(0, 16) : "—";
}

(async () => {
  const columns = "book_id, child_name, language, illustration_style, payment_status, purchase_unlocked, cover_image, full_images, generated_book, created_at, updated_at";

  if (oneBook) {
    const { data, error } = await supabase.from("books").select(columns).eq("book_id", oneBook).maybeSingle();
    if (error) throw error;
    if (!data) { console.log(`no book ${oneBook}`); return; }

    const pages   = data.generated_book?.pages || [];
    const images  = data.full_images || [];
    const missing = missingOf(data);
    console.log(`\nbook        ${data.book_id}`);
    console.log(`child       ${data.child_name || "—"}   (${data.language || "?"})`);
    console.log(`style       ${data.illustration_style || "—"}`);
    console.log(`created     ${shortDate(data.created_at)}      updated ${shortDate(data.updated_at)}`);
    console.log(`payment     ${data.payment_status || "—"}   unlocked=${!!data.purchase_unlocked}`);
    console.log(`status      recorded=${data.generated_book?.generationStatus || "(none)"}   measured=${missing.length ? "FAILED" : "complete"}`);
    if (data.generated_book?.generationFailedAt) console.log(`failed at   ${shortDate(data.generated_book.generationFailedAt)}`);
    // The three records the owner asked to see in the tracking tool
    // (ruling 2026-12-14): a gate stop, an editor that fell, and law 3's
    // ladder. Display only — the enforcement lives in the engine.
    if (data.generated_book?.qualityGate) {
      console.log(`gate        BLOCKED by ${data.generated_book.qualityGate} — resume is refused; the story must be rewritten, not re-illustrated`);
    }
    if (data.generated_book?.editorFailed) {
      console.log(`editor      FAILED ${shortDate(data.generated_book.editorFailed.at)} — the book shipped UNEDITED (allowed only because law 3 passed): ${data.generated_book.editorFailed.reason}`);
    }
    if (data.generated_book?.law3Record) {
      const r3 = data.generated_book.law3Record;
      console.log(`law 3       attempts=${r3.storyAttempts ?? "?"} · pre-edit ${r3.preEditVerdict} · shipped ${r3.postEditVerdict} · ${r3.ladder}`);
    }
    console.log(`cover       ${data.cover_image ? "yes" : "MISSING"}`);
    console.log(`pages       ${images.filter(Boolean).length}/${pages.length} illustrated`);

    // ── the prompt/overlap gate, display only ────────────────────────────────
    // Two things it CANNOT tell you, stated so the line is not over-read: it
    // compares words, not places, so two pages in the same kitchen described in
    // different words score as different scenes; and a high score is a question
    // for the eye, not a verdict.
    if (pages.length) {
      const g = scoreImagePrompts(pages);
      const f = g.counts;
      console.log(`framing     wide=${f["wide establishing shot"]} full-body=${f["full-body shot"]} medium=${f["medium shot"]} close-up=${f["close-up"]}`);
      console.log(`overlap     worst pair ${g.worstPair ? `${g.worstPair[0]}↔${g.worstPair[1]}` : "—"} at ${(g.worstOverlap * 100).toFixed(0)}% shared content words (threshold 60%)`);
      console.log(`gate        ${g.honoured ? "honoured" : "NOT honoured — display only, nothing was blocked"}`);
      for (const r of g.reasons) console.log(`            · ${r}`);
      console.log(`            (word overlap, not place — judge the two pages by eye)`);
    }
    if (missing.length) {
      console.log(`missing     ${missing.join(", ")}`);
      console.log(`\nto fix one illustration (owner token required):`);
      for (const m of missing) {
        console.log(`  POST /api/books/${data.book_id}/regenerate-page   {"target": ${m === "cover" ? '"cover"' : m}}`);
      }
    }
    console.log("");
    return;
  }

  const { data, error } = await supabase
    .from("books")
    .select(columns)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;

  const rows = (data || []).map(r => {
    const pages  = r.generated_book?.pages || [];
    const images = r.full_images || [];
    const missing = missingOf(r);
    // Display only. "—" when there is no story yet, so an empty cell is never
    // mistaken for a perfect score.
    const gate = pages.length ? scoreImagePrompts(pages) : null;
    return {
      id: r.book_id.substring(0, 8),
      ovlp: gate ? `${(gate.worstOverlap * 100).toFixed(0)}%${gate.honoured ? "" : "!"}` : "—",
      child: (r.child_name || "—").substring(0, 14),
      created: shortDate(r.created_at),
      imgs: `${images.filter(Boolean).length}/${pages.length}`,
      cover: r.cover_image ? "y" : "-",
      measured: missing.length ? "FAILED" : "complete",
      recorded: r.generated_book?.generationStatus || "-",
      paid: r.purchase_unlocked ? "paid" : (r.payment_status || "-"),
      missing,
    };
  });

  const shown = failedOnly ? rows.filter(r => r.measured === "FAILED") : rows;

  const h = ["book", "child", "created", "imgs", "cvr", "ovlp", "measured", "recorded", "paid", "missing"];
  const w = [8, 14, 16, 6, 3, 5, 8, 8, 6, 24];
  const line = (c) => c.map((v, i) => String(v).padEnd(w[i])).join(" ");
  console.log(`\n${line(h)}`);
  console.log(w.map(n => "-".repeat(n)).join(" "));
  for (const r of shown) {
    console.log(line([r.id, r.child, r.created, r.imgs, r.cover, r.ovlp, r.measured, r.recorded, r.paid, r.missing.join(",") || "—"]));
  }
  console.log(`\novlp = worst pair of imagePrompts sharing content words; "!" = the gate`);
  console.log(`       reported something. Display only — it never blocked a book. It`);
  console.log(`       compares WORDS, not places, so it is a hint for the eye.`);

  const failed = rows.filter(r => r.measured === "FAILED");
  const paidFailed = failed.filter(r => r.paid === "paid");
  console.log(`\n${shown.length} shown of ${rows.length} newest  ·  ${failed.length} incomplete  ·  ${paidFailed.length} incomplete AND PAID`);
  if (paidFailed.length) {
    console.log(`\n!! ${paidFailed.length} paid book(s) are missing illustrations — these are the ones that matter:`);
    for (const r of paidFailed) console.log(`!!   ${r.id}  ${r.child}  missing ${r.missing.join(",")}`);
  }

  // A recorded status that contradicts the files is a bug in the recording, and
  // is the kind of thing that silently rots. Say it out loud.
  const disagree = rows.filter(r => r.recorded !== "-" &&
    ((r.recorded === "complete") !== (r.measured === "complete")));
  if (disagree.length) {
    console.log(`\n?? ${disagree.length} book(s) where the recorded status disagrees with the actual files:`);
    for (const r of disagree) console.log(`??   ${r.id}  recorded=${r.recorded}  measured=${r.measured}  missing ${r.missing.join(",") || "nothing"}`);
  }
  console.log("");
})().catch(err => {
  console.error("book-monitor failed:", err.message);
  process.exit(1);
});
