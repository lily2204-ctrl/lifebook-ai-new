// Fixture driver for the 2026-12-14 silent-failure proofs. DB-only: it inserts,
// patches, shows and deletes FIXTURE rows in `books`. It never calls a model and
// never spends. Every book it creates is named "FIXTURE-..." so cleanup deletes
// by that prefix and nothing else — a real book cannot be swept in.
//
// Usage:
//   node --env-file=.env tools/debug/_fixture-silent-failures.mjs create-blocked
//   node --env-file=.env tools/debug/_fixture-silent-failures.mjs create-complete
//   node --env-file=.env tools/debug/_fixture-silent-failures.mjs set-status <id> <status|->
//   node --env-file=.env tools/debug/_fixture-silent-failures.mjs set-email  <id> <email|->
//   node --env-file=.env tools/debug/_fixture-silent-failures.mjs show <id>
//   node --env-file=.env tools/debug/_fixture-silent-failures.mjs cleanup
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const [cmd, id, value] = process.argv.slice(2);

const stubPages = (n) => Array.from({ length: n }, (_, i) => ({
  pageNumber: i + 1,
  text: `עמוד בדיקה ${i + 1} — שורה שאינה סיפור אמיתי.`,
  imagePrompt: `fixture page ${i} — never to be illustrated`,
}));

// A real, tiny JPEG as a data URL would bloat the row for nothing; the proofs
// only check PRESENCE (missingIllustrations) and never fetch these.
const FAKE_IMG = "https://example.invalid/fixture.jpg";

async function insert(row) {
  const { error } = await sb.from("books").insert(row);
  if (error) throw new Error(error.message);
  console.log(row.book_id);
}

if (cmd === "create-blocked") {
  // The shape a quality-gate stop leaves behind: full story, zero images,
  // generationStatus=blocked_by_quality_gate with the gate named.
  await insert({
    book_id: randomUUID(),
    child_name: "FIXTURE-blocked",
    child_age: "5",
    language: "he",
    illustration_style: "Soft Storybook",
    story_idea: "fixture — resume refusal proof",
    generated_book: {
      title: "ספר בדיקה חסום",
      pages: stubPages(12),
      generationStatus: "blocked_by_quality_gate",
      qualityGate: "law 3",
      generationFailedAt: new Date().toISOString(),
    },
    full_images: [],
    payment_status: "pending",
    purchase_unlocked: false,
  });
} else if (cmd === "create-fresh") {
  // No generated_book at all — the shape of a brand-new wizard book, so
  // generate-full takes the FULL STEP 2 path instead of a resume. No photo on
  // purpose: even if a run escapes its stop, no illustration can be drawn.
  await insert({
    book_id: randomUUID(),
    child_name: "FIXTURE-fresh-נועה",
    child_age: "6",
    child_gender: "girl",
    language: "he",
    illustration_style: "Soft Storybook",
    story_idea: "נועה מוצאת חלוק נחל מנצנץ בחצר ורוצה לגלות מאיפה הגיע",
    generated_book: null,
    full_images: [],
    payment_status: "pending",
    purchase_unlocked: false,
  });
} else if (cmd === "create-complete") {
  // A COMPLETE book (cover + every page image present) so unlock/resend send
  // the book-ready email and never start a generation.
  await insert({
    book_id: randomUUID(),
    child_name: "FIXTURE-complete",
    child_age: "5",
    language: "he",
    illustration_style: "Soft Storybook",
    story_idea: "fixture — email alert proof",
    generated_book: { title: "ספר בדיקה שלם", pages: stubPages(2), generationStatus: "complete" },
    cover_image: FAKE_IMG,
    full_images: [FAKE_IMG, FAKE_IMG],
    customer_email: "",
    payment_status: "paid",
    purchase_unlocked: true,
  });
} else if (cmd === "set-status" && id) {
  const { data, error } = await sb.from("books").select("generated_book, child_name").eq("book_id", id).single();
  if (error) throw new Error(error.message);
  if (!data.child_name.startsWith("FIXTURE-")) throw new Error("refusing to touch a non-fixture book");
  const gb = { ...data.generated_book };
  if (value === "-") { delete gb.generationStatus; delete gb.qualityGate; }
  else gb.generationStatus = value;
  const { error: e2 } = await sb.from("books").update({ generated_book: gb }).eq("book_id", id);
  if (e2) throw new Error(e2.message);
  console.log(`status -> ${value}`);
} else if (cmd === "set-photo" && id) {
  // For the early-cover proof only: gives a fixture a REAL cropped photo (a URL
  // copied from an existing book's row) so the cover path can actually draw.
  const { data, error } = await sb.from("books").select("child_name").eq("book_id", id).single();
  if (error) throw new Error(error.message);
  if (!data.child_name.startsWith("FIXTURE-")) throw new Error("refusing to touch a non-fixture book");
  const { error: e2 } = await sb.from("books").update({ cropped_photo: value === "-" ? null : value }).eq("book_id", id);
  if (e2) throw new Error(e2.message);
  console.log(`photo -> ${value}`);
} else if (cmd === "set-email" && id) {
  const { data, error } = await sb.from("books").select("child_name").eq("book_id", id).single();
  if (error) throw new Error(error.message);
  if (!data.child_name.startsWith("FIXTURE-")) throw new Error("refusing to touch a non-fixture book");
  const { error: e2 } = await sb.from("books").update({ customer_email: value === "-" ? "" : value }).eq("book_id", id);
  if (e2) throw new Error(e2.message);
  console.log(`email -> ${value}`);
} else if (cmd === "show" && id) {
  const { data, error } = await sb.from("books").select("book_id, child_name, customer_email, payment_status, purchase_unlocked, cover_image, full_images, generated_book").eq("book_id", id).single();
  if (error) throw new Error(error.message);
  const gb = data.generated_book || {};
  console.log(JSON.stringify({
    book: data.book_id, child: data.child_name, email: data.customer_email,
    paid: data.purchase_unlocked, pages: gb.pages?.length || 0,
    images: (data.full_images || []).filter(Boolean).length, cover: !!data.cover_image,
    generationStatus: gb.generationStatus || null, qualityGate: gb.qualityGate || null,
    editorFailed: gb.editorFailed || null, law3Record: gb.law3Record ? { ladder: gb.law3Record.ladder } : null,
  }, null, 2));
} else if (cmd === "cleanup") {
  const { data, error } = await sb.from("books").select("book_id, child_name").like("child_name", "FIXTURE-%");
  if (error) throw new Error(error.message);
  for (const r of data) {
    const { error: e2 } = await sb.from("books").delete().eq("book_id", r.book_id);
    console.log(`${e2 ? "FAILED " + e2.message : "deleted"}  ${r.book_id}  ${r.child_name}`);
  }
  if (!data.length) console.log("no fixture books found");
} else {
  console.error("usage: create-blocked | create-fresh | create-complete | set-status <id> <v|-> | set-email <id> <v|-> | set-photo <id> <url|-> | show <id> | cleanup");
  process.exit(1);
}
