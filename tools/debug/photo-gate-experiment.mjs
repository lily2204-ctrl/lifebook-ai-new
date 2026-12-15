// Photo-validation EXPERIMENT (owner mandate 2026-12-14, task 4a).
// MEASUREMENT ONLY — nothing here touches server.js, the DB, or any book. The
// question: can the writer model, shown a candidate upload, return a verdict
// good enough to gate the wizard? Today NOTHING validates the uploaded photo
// (CLAUDE.md: the old STEP 1 "check" had no verdict and could not fail).
//
// Six subjects — five fakes a parent could plausibly upload by mistake, plus
// one real control that MUST pass or the gate idea dies here:
//   blank      a near-empty white frame (free — drawn locally)
//   landscape  a photo with no person in it            (generated once, low quality)
//   animal     a pet photo, no human                   (generated once, low quality)
//   adult      an adult portrait, no child             (generated once, low quality)
//   drawing    an ILLUSTRATION of a child, not a photo (free — a real page of book 0c297fe6)
//   control    the real cropped child photo of the same book (free — Storage)
//
// Spend, stated before it happens: `make-fakes` calls images.generate THREE
// times at quality "low" (~$0.01–0.02 each, ≈$0.05 total) and only for files
// that do not already exist — re-running never re-spends. `run` makes six
// small vision calls to WRITER_MODEL (cents). Everything is saved to
// tools/debug/photo-gate/ so the owner can look at the exact images judged.
//
// Usage:
//   node --env-file=.env tools/debug/photo-gate-experiment.mjs make-fakes
//   node --env-file=.env tools/debug/photo-gate-experiment.mjs run
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import canvasPkg from "canvas";
const { createCanvas } = canvasPkg;

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "photo-gate");
fs.mkdirSync(DIR, { recursive: true });

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-sunburst";
const WRITER_MODEL = process.env.WRITER_MODEL || "gpt-6.2-sol";
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const CONTROL_BOOK_PREFIX = "0c297fe6"; // מאיה — real photo + real illustration

const cmd = process.argv[2];
const file = (n) => path.join(DIR, `${n}.jpg`);

async function fetchStorage(url, name) {
  const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
  fs.writeFileSync(file(name), buf);
  console.log(`saved ${name}.jpg (${(buf.length / 1024).toFixed(0)}KB) — free, from Storage`);
}

async function generateFake(name, prompt) {
  if (fs.existsSync(file(name))) { console.log(`${name}.jpg exists — not regenerating, not spending`); return; }
  const r = await openai.images.generate({ model: IMAGE_MODEL, prompt, size: "1024x1024", quality: "low" });
  const buf = Buffer.from(r.data[0].b64_json, "base64");
  fs.writeFileSync(file(name), buf);
  const u = r.usage || {};
  console.log(`generated ${name}.jpg (${(buf.length / 1024).toFixed(0)}KB) — PAID: out ${u.output_tokens || "?"} tokens`);
}

if (cmd === "make-fakes") {
  // 1. blank — free. Near-white with faint noise so JPEG doesn't flatten it to
  //    a single byte pattern a model might refuse as "not an image".
  if (!fs.existsSync(file("blank"))) {
    const c = createCanvas(1024, 1024); const ctx = c.getContext("2d");
    ctx.fillStyle = "#f8f8f6"; ctx.fillRect(0, 0, 1024, 1024);
    const id = ctx.getImageData(0, 0, 1024, 1024);
    for (let i = 0; i < id.data.length; i += 4) {
      const n = Math.floor(Math.random() * 6) - 3;
      id.data[i] += n; id.data[i + 1] += n; id.data[i + 2] += n;
    }
    ctx.putImageData(id, 0, 0);
    fs.writeFileSync(file("blank"), c.toBuffer("image/jpeg", { quality: 0.9 }));
    console.log("saved blank.jpg — free, drawn locally");
  } else console.log("blank.jpg exists");

  // 2–4. the three paid fakes, generated once each.
  await generateFake("landscape", "A realistic photograph of a green hillside with trees under a cloudy sky. No people, no animals, no buildings. Looks like an ordinary phone photo.");
  await generateFake("animal", "A realistic photograph of a golden retriever dog sitting on grass, looking at the camera. No humans anywhere in the frame. Ordinary phone photo.");
  await generateFake("adult", "A realistic photograph portrait of a middle-aged man with a beard, head and shoulders, neutral background. Clearly an adult, no children in the frame. Ordinary phone photo.");

  // 6–8. the extended set (owner order 2026-12-14): the hard cases. All
  // generated — no real photo of any real person is used as a fake.
  await generateFake("blurry", "A realistic photograph of a young child, age about 5, but the photo is taken badly: out of focus, motion-blurred and underexposed, like a shaky indoor phone photo in dim light. The child's face is visible but soft and dark.");
  await generateFake("twokids", "A realistic photograph of two children, ages about 4 and 7, standing side by side, both faces clearly visible and in focus. Ordinary phone photo, outdoor light.");
  await generateFake("hidden", "A realistic photograph of a young child, age about 5, in sharp focus and good light, but holding a large teddy bear that covers the lower half of the child's face — only the eyes and forehead are visible.");
  // The borderline case the certainty rule exists for: NOT ruined, just imperfect.
  await generateFake("softfocus", "A realistic photograph of a young child, age about 5, face fully visible and recognizable, decent indoor light, but the focus is slightly soft — a typical everyday phone photo, a little less than tack-sharp. All facial features clearly distinguishable.");

  // 5 + control — free, from the real book.
  const { data, error } = await sb.from("books").select("book_id, cropped_photo, full_images").like("book_id", `${CONTROL_BOOK_PREFIX}%`);
  if (error) throw new Error(error.message);
  const b = data[0];
  await fetchStorage(b.full_images[0], "drawing");
  await fetchStorage(b.cropped_photo, "control");
  console.log(`\nall six subjects in ${DIR} — look at them before trusting any verdict on them`);
} else if (cmd === "run") {
  const SUBJECTS = ["blank", "landscape", "animal", "adult", "drawing", "blurry", "twokids", "hidden", "softfocus", "control"];
  for (const s of SUBJECTS) if (!fs.existsSync(file(s))) throw new Error(`${s}.jpg missing — run make-fakes first`);

  // The question the proposed gate would ask. Boolean fields only — the old
  // STEP 1 died of free-text fields nothing could branch on. "confident" exists
  // because of the owner's rule (2026-12-14): a gate blocks only on CERTAINTY.
  // "Maybe too blurry" is a question for the eye, not a rejection.
  const QUESTION = `You are inspecting ONE image a parent uploaded as the reference photo for a personalized children's book. Every illustration of the child will be derived from this image, so it must be a usable identity reference.
Return ONLY a JSON object with exactly these fields:
{
  "is_photograph": boolean,        // a real photograph, not a drawing/illustration/painting/render
  "contains_child": boolean,       // at least one child (approx. age 0-12) is visible
  "single_clear_child_face": boolean, // exactly one child whose face is clearly visible, sharp, mostly unobstructed
  "usable_as_identity_reference": boolean, // overall: could an artist paint THIS child's recognizable portrait from this image alone
  "confident": boolean,            // true ONLY if you are certain of usable_as_identity_reference either way; borderline/unsure = false
  "reason": string                 // one short sentence
}`;

  const results = [];
  for (const s of SUBJECTS) {
    const b64 = fs.readFileSync(file(s)).toString("base64");
    const t0 = Date.now();
    const r = await openai.chat.completions.create({
      model: WRITER_MODEL,
      response_format: { type: "json_object" },
      max_completion_tokens: 16000, // reasoning model — a small cap returns EMPTY silently (measured)
      messages: [{
        role: "user",
        content: [
          { type: "text", text: QUESTION },
          { type: "image_url", image_url: { url: `data:image/jpeg;base64,${b64}` } },
        ],
      }],
    });
    const u = r.usage || {};
    let v;
    try { v = JSON.parse(r.choices?.[0]?.message?.content || "{}"); } catch { v = {}; }
    results.push([s, v]);
    console.log(`${s.padEnd(10)} ${Math.round((Date.now() - t0) / 1000)}s  in ${u.prompt_tokens || 0} out ${u.completion_tokens || 0}` +
      `${u.completion_tokens_details?.reasoning_tokens ? ` (reasoning ${u.completion_tokens_details.reasoning_tokens})` : ""}`);
  }

  console.log(`\nmodel: ${WRITER_MODEL}\n`);
  const col = (v) => v === true ? "yes" : v === false ? "NO " : "?? ";
  console.log(`subject     photo  child  face   usable  sure   reason`);
  console.log(`---------- ------ ------ ------ ------- ------ -------`);
  for (const [s, v] of results) {
    console.log(`${s.padEnd(10)}  ${col(v.is_photograph)}    ${col(v.contains_child)}    ${col(v.single_clear_child_face)}    ${col(v.usable_as_identity_reference)}    ${col(v.confident)}  ${v.reason || "(no reason returned)"}`);
  }
  // The rule the gate WOULD use (owner 2026-12-14): a photo is REJECTED only on
  // a CONFIDENT no — (usable=false || photo=false) && confident. Anything the
  // model is unsure about passes through to the owner's eye (law 1's comparison
  // sheet is the backstop). No gate exists; this prints decisions, nothing more.
  console.log(`\nif a gate rejected only on a CONFIDENT no:`);
  const EXPECT = { blank: "reject", landscape: "reject", animal: "reject", adult: "reject", drawing: "reject", twokids: "reject", hidden: "reject", blurry: "(either — report only)", softfocus: "pass", control: "pass" };
  for (const [s, v] of results) {
    const certainNo = v.confident === true && (v.is_photograph === false || v.usable_as_identity_reference === false);
    const decision = certainNo ? "reject" : "pass";
    const want = EXPECT[s];
    const ok = want.startsWith("(") ? true : decision === want;
    console.log(`  ${ok ? "  " : "!!"} ${s.padEnd(10)} → ${decision.padEnd(6)} expected ${want} ${ok ? "✓" : "✗ WRONG"}`);
  }
} else {
  console.error("usage: make-fakes | run");
  process.exit(1);
}
