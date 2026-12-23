import express from "express";
import cors from "cors";
import OpenAI, { toFile } from "openai";
import path from "path";
import fs from "fs";
import os from "os";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import bcrypt from "bcryptjs";
import jwt    from "jsonwebtoken";
import { scoreImagePrompts } from "./composition-gate.js";
import { RATE_LIMIT_MAX_ATTEMPTS, isRateLimit, rateLimitWaitMs } from "./ratelimit.js";
import { withSaveRetry } from "./savewrite.js";
// Daily spend protection — owner mandate 2026-12-16. Imported, never re-typed:
// tools/spend-proof.mjs proves the gate by importing spend.js, so the rule it
// proves is the rule that runs. The gate sits INSIDE every function that calls
// OpenAI (callWriter, validateReferencePhoto, generatePageImageV2, the health
// check) — not only at endpoints — so a book that crosses the cap MID-RUN
// stops at the next call, and no new call path can be added without walking
// past the gate.
import {
  initSpend, assertSpendAllowed, recordSpend, getDaySpend, spendDay,
  MEASURED_IMAGE_COST, SPEND_DAILY_CALL_LIMIT, SPEND_DAILY_DOLLAR_CAP,
  SPEND_WARN_FRACTION, SpendCapError,
} from "./spend.js";
// Law 2 — exact 2:3, measured on the pixels that actually came back (owner
// mandate 2026-12-16). Imported, never re-typed, for the same reason as the
// other laws: tools/law2-proof.mjs imports law2.js, so the gate it proves is
// the gate that runs. normalizeImageToBase64 — the single funnel every
// returned image passes through — now lives there, with the gate inside it.
import { normalizeImageToBase64 } from "./law2.js";
// Delivery immunity — owner mandate 2026-12-16 (group ד). recordFailure is the
// failure record that survives a database crash (local file, sync append,
// never throws); the safety net catches what nothing else caught. Imported,
// never re-typed: tools/delivery-immunity-proof.mjs imports failsafe.js, so
// the recorder it proves is the recorder that runs.
import { recordFailure, installProcessSafetyNet } from "./failsafe.js";
installProcessSafetyNet();
// Law 4 — the world moves and the plot is a plot. Wizard only, by owner ruling:
// a template carries its own cast, places and bible, and law 4 would fight it.
// Imported rather than re-typed for the same reason as laws 1 and 3 — the test
// in tools/dump-law4.mjs imports this file, so the rule it proves is the rule
// that runs.
import {
  law4Standard, law4Rules, measureLaw4, parseScenePlan, parsePagePlan,
  castLookSentence, formatPlan, shouldWarnAboutSinglePlace,
  COVER_ANGLES, parseCoverPlan, coverCompositionSentence,
} from "./law4.js";
// The skeleton draw (owner ruling 2026-12-08). Imported, never re-typed, for the
// same reason as law 3 and law 4: tools/dump-variety.mjs proves the lists and the
// memory by importing this very file.
import {
  drawVariety, varietyRules, parseVarietyEcho, measureVariety, formatVariety,
  drawSideAnimal, backgroundKindsToAvoid, BACKGROUND_KINDS,
} from "./variety.js";
// The art-director stage (owner ruling 2026-12-08). Imported for the same reason
// as the laws above: tools/dump-director.mjs proves the gate by importing this
// file, so the rule it proves is the rule that runs.
import {
  buildDirectorPrompt, parseDirection, measureDirection, applyDirection, formatDirection,
} from "./director.js";
// Law 1.3 — the appearance filter. Imported for the same reason law 3 is: the
// test imports this file, so the rule proved by the test is the rule that runs.
// protectAppearance is law 4's half of the deal: a secondary character's look,
// spliced in by code, is wrapped in sentinels the filter must not cross.
import { stripAppearanceWords, findTruncation, protectAppearance } from "./law1.js";
// Law 3 (LIFEBOOK_SPEC.md §1ב). Imported, never re-typed: the owner chose this
// configuration by reading real texts out of tools/writing-experiment.cjs, and
// that harness imports this same file. A rule proved in an experiment and then
// copied into production is a rule that drifts.
import {
  law3Rules, law3SampleBlock, buildEditorPrompt, buildFixWordsPrompt,
  measure as measureLaw3, law3Failures, formatMeasurement,
  measureAgeLanguage, findSoundWords, diffWords, mergeEditedPages,
  mergeRepairedPages, pageIndexes,
} from "./law3.js";
// The craft layer — stage 1 of the fiction fix (owner order 2026-12-20). The
// "yes" side of the writing: law 3 forbids, this demands — the engine from the
// parent's idea, the causal chain, the one emotional moment, the read-aloud
// music. Imported, never re-typed, for the law-3 reason: tools/craft-proof.mjs
// proves this gate by importing this file.
import {
  craftRules, craftSampleBlock, measureCraft, craftFeedback,
  formatCraftMeasurement, parseCraftEcho, CRAFT_SCHEMA_SNIPPET,
} from "./craft.js";

// ── Image model ──────────────────────────────────────────────────────────────
// Supreme illustration law 1 (LIFEBOOK_SPEC.md §1א): every illustration of the
// child is produced by images.edit from the reference photo. There is no flag
// to turn that off — a switch that can disable it IS the violation — so the old
// USE_IMAGE_EDIT feature flag and the whole text-to-image pipeline are gone.
//
// One setting, one call site. After the law-1.2 cleanup this is the only image
// model reference left in this file.
//
// OPEN TASK: gpt-image-2.6 has no dated snapshot yet (only 2.5 has
// -2026-09-08). Pin a dated version here the day one ships, so a silent
// upstream change cannot alter identity or aspect ratio under our feet.
const IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-sunburst";

const app = express();
app.use(cors());

// ─── LemonSqueezy webhook needs the RAW body for signature verification ───────
// express.raw MUST run before express.json for the webhook route
app.use("/webhooks/lemonsqueezy", express.raw({ type: "*/*", limit: "25mb" }));
app.use("/webhooks/shopify", express.raw({ type: "*/*", limit: "25mb" }));
// JSON body parser — explicitly skip webhook routes so raw buffer is preserved
app.use((req, res, next) => {
  if (req.path.startsWith("/webhooks/")) return next();
  express.json({ limit: "25mb" })(req, res, next);
});

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

app.use(express.static(path.join(__dirname, "public")));

// ─── Clients ──────────────────────────────────────────────────────────────────
// The boot gate. Before this existed, `npm start` without the env file died on
// whichever client constructor happened to throw first ("OPENAI_API_KEY
// missing", from inside the OpenAI SDK), and said nothing about WHY the key was
// absent. Found 2026-12-15: `npm start` had NEVER loaded .env — every working
// server had been started by hand with `node --env-file=.env server.js`, so the
// habit was the fix and the repo never carried it. The script now loads .env
// when the file exists (--env-file-if-exists) and falls through to
// platform-provided env vars when it does not — the same command works on the
// Mac and on a deploy platform. Either way THIS check is the only gate: it
// names every missing key, and the server never rises silently without them.
{
  const required = ["OPENAI_API_KEY", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length) {
    console.error(`FATAL: missing env vars: ${missing.join(", ")}`);
    console.error(`The server cannot generate books without them.`);
    console.error(`Locally: npm start (loads .env if the file exists).`);
    console.error(`On a platform: set the env vars in the platform dashboard.`);
    process.exit(1);
  }
}
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// ── The writing models ───────────────────────────────────────────────────────
// The owner chose this configuration ("גרסה כ'") by reading real texts out of
// tools/writing-experiment.cjs, and the names match that harness exactly
// (STRONG_MODEL there) so the same env var moves both.
//
// The editor defaults to the same model as the writer because that is what was
// measured; it is a separate var only so a cheaper editor can be tried without
// touching the writer, which is the half the owner approved by eye.
const WRITER_MODEL = process.env.WRITER_MODEL || "gpt-6.2-sol";
const EDITOR_MODEL = process.env.EDITOR_MODEL || WRITER_MODEL;

// Writer and editor calls. Three things differ from the old gpt-4o-mini call
// and all three are load-bearing:
//  1. NO `temperature` — the reasoning models reject it outright.
//  2. `max_completion_tokens: 16000`. A reasoning model spends the cap on
//     thinking before it emits a single visible token, so a cap that looks
//     generous for 12 short pages is not. Measured: at 400 the gpt-6 family
//     returned EMPTY, with no error — a silent blank story.
//  3. Usage is logged per call, so a book's story cost can be read off the log
//     instead of estimated. Reasoning tokens are billed as output and are
//     invisible in `completion_tokens` alone, so they are printed separately.
async function callWriter(model, prompt, label, bookId) {
  const t0 = Date.now();
  // Spend gate (owner mandate 2026-12-16): checked before the call leaves the
  // process; the call is recorded even if it throws, because an attempted call
  // may still bill. Text calls carry dollars=0 in the ledger — see spend.js
  // for why — and are guarded by the daily CALL limit.
  await assertSpendAllowed("text");
  let r;
  try {
    r = await openai.chat.completions.create({
      model,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: prompt }],
      max_completion_tokens: 16000,
    });
  } finally {
    await recordSpend("text", { bookId });
  }
  const u = r.usage || {};
  console.log(`generate-full [${bookId}]: ${label} [${model}] ${Math.round((Date.now() - t0) / 1000)}s — in ${u.prompt_tokens || 0} out ${u.completion_tokens || 0}` +
    `${u.completion_tokens_details?.reasoning_tokens ? ` (reasoning ${u.completion_tokens_details.reasoning_tokens})` : ""}`);
  return r;
}

// Same call, parsed. A malformed body returns {} rather than throwing, because
// every caller already treats "wrong number of pages" as "discard this round
// and keep what I had" — and an empty object is wrong in exactly that way.
async function callWriterJson(model, prompt, label, bookId) {
  const r = await callWriter(model, prompt, label, bookId);
  try { return JSON.parse(r.choices?.[0]?.message?.content || "{}"); }
  catch { return {}; }
}

// ── Photo gate — the uploaded photo is judged the moment it arrives ──────────
// Owner mandate 2026-12-14. The deleted STEP 1 "check" could not fail: eight
// free-text fields, no verdict, its own catch swallowing every error. This is
// the opposite shape — boolean fields only, and rejection ONLY on a CONFIDENT
// no (owner rule: "אולי מטושטש" is a question for the eye, not a rejection).
// Proved before implementation on 10 subjects — 5 obvious fakes, 3 hard cases
// (blurry, two kids, half-hidden face), 1 borderline soft-focus that MUST pass,
// 1 real control — 10/10 in both directions. The wording below is the exact
// wording that was measured; see tools/debug/photo-gate-experiment.mjs.
const PHOTO_GATE_QUESTION = `You are inspecting ONE image a parent uploaded as the reference photo for a personalized children's book. Every illustration of the child will be derived from this image, so it must be a usable identity reference.
Return ONLY a JSON object with exactly these fields:
{
  "is_photograph": boolean,        // a real photograph, not a drawing/illustration/painting/render
  "contains_child": boolean,       // at least one child (approx. age 0-12) is visible
  "single_clear_child_face": boolean, // exactly one child whose face is clearly visible, sharp, mostly unobstructed
  "usable_as_identity_reference": boolean, // overall: could an artist paint THIS child's recognizable portrait from this image alone
  "confident": boolean,            // true ONLY if you are certain of usable_as_identity_reference either way; borderline/unsure = false
  "reason": string                 // one short sentence
}`;

async function validateReferencePhoto(photoDataUrl) {
  const t0 = Date.now();
  // Spend gate (owner mandate 2026-12-16). When the cap is reached this throws,
  // the /api/photo-check catch answers "לא הצלחנו לבדוק" and the upload is
  // refused — the gate fails CLOSED, never silently passes a photo unchecked.
  await assertSpendAllowed("photo-check");
  let r;
  try {
    r = await openai.chat.completions.create({
      model: WRITER_MODEL,
      response_format: { type: "json_object" },
      max_completion_tokens: 16000, // reasoning model — a small cap returns EMPTY silently (measured)
      messages: [{
        role: "user",
        content: [
          { type: "text", text: PHOTO_GATE_QUESTION },
          { type: "image_url", image_url: { url: photoDataUrl } },
        ],
      }],
    });
  } finally {
    await recordSpend("photo-check");
  }
  const u = r.usage || {};
  console.log(`[photo-check] [${WRITER_MODEL}] ${Math.round((Date.now() - t0) / 1000)}s — in ${u.prompt_tokens || 0} out ${u.completion_tokens || 0}` +
    `${u.completion_tokens_details?.reasoning_tokens ? ` (reasoning ${u.completion_tokens_details.reasoning_tokens})` : ""}`);
  try { return JSON.parse(r.choices?.[0]?.message?.content || "{}"); }
  catch { return {}; }
}

// The friendly Hebrew rejection — plural, with the reason and a tip, per the
// owner's wording of the mandate. The booleans pick the message; the gate
// DECISION never depends on which message was picked.
function photoGateMessage(v) {
  if (v.is_photograph === false)
    return "נראה שהתמונה שהעליתם היא איור או ציור, לא תצלום. כל איורי הספר מצוירים מתוך תצלום אמיתי — העלו בבקשה תמונה של הילד או הילדה מהמצלמה או מהגלריה.";
  if (v.contains_child === false)
    return "לא מצאנו ילד או ילדה בתמונה שהעליתם. העלו בבקשה תצלום שבו הילד או הילדה נראים בבירור.";
  if (v.single_clear_child_face === false)
    return "קשה לזהות בתמונה פנים ברורות של ילד אחד — אולי יש בה כמה ילדים, או שהפנים מוסתרות או מטושטשות. העלו בבקשה תצלום שבו הילד או הילדה לבד, והפנים גלויות, חדות ומוארות.";
  return "מהתמונה הזו יהיה קשה לצייר את הילד או הילדה בצורה מדויקת. העלו בבקשה תצלום חד ומואר שבו הפנים נראות היטב.";
}

// ── Image-to-image identity pipeline helpers ──────────────────────────────────
// Law 1.3 draws a line between a POINTER at the reference photograph and a
// DESCRIPTION of what is in it. A pointer is allowed and useful; a description
// competes with the photograph and drifts the child into someone else. This is
// the pointer, used wherever a prompt once carried words about the child's looks.
const IDENTITY_POINTER =
  "The hero is the child in the reference photograph. Identity comes from that " +
  "photograph alone — never from a written description of hair, eyes, skin, " +
  "face or age.";

// ── Rules for the WRITING model, shared by both story prompts ───────────────
// Wizard and template mode both get these, defined once so the two prompts
// cannot drift apart. Measured on the 2026-12-03 test book, which is why the
// wording is this blunt — see the comment on each.

// Owner ruling 2026-12-03. The first version of this rule said "either name
// what the hands hold, or state plainly that they hold nothing", and offered
// example phrasings. Measured over 12 pages: 7 assigned the hands through a
// verb (petting, stirring, holding the kite string), 5 left them unassigned
// (running, lying, standing near a table, peering into the oven, looking out
// of the window), and ZERO ever used the "holds nothing" half. A choice the
// model can decline is a choice it declines, so the escape hatch is now a
// fixed required phrase instead of an invitation.
const HANDS_RULE =
  `- MANDATORY on every single imagePrompt, no exceptions: say what the hero's hands are doing. ` +
  `If the hands hold, touch or carry something, name it. If they do not, write the exact words "hands empty and relaxed". ` +
  `An imagePrompt that describes running, lying, sitting, standing or looking and says nothing about the hands is incomplete — fix it before you return it. ` +
  `The reason is concrete: the illustrator is forbidden to invent props, so a hand you leave unassigned is drawn empty and awkward, ` +
  `and in an earlier test an unassigned hand was filled with an ice cream the story never mentioned.`;

// Owner ruling 2026-12-03. On the test book the writing model never mentioned
// clothing at all, so the illustrator invented it per page — a green cloak and
// a leather jerkin for a story about baking cookies in a kitchen. Clothing is
// explicitly NOT part of law 1.3: identity comes from the photograph, clothing
// comes from the story. So the fix is to make the writer decide it, once.
const OUTFIT_RULE =
  `- Dress the hero in ONE outfit for the whole book. Write the outfit in ENGLISH, always — like imagePrompt and unlike every other field, ` +
  `even when the story itself is in Hebrew. (Measured 2026-12-03: left unsaid, the model wrote the outfit in Hebrew to match the story, ` +
  `the English imagePrompts could not repeat a Hebrew phrase, and the outfit reached 0 of 12 pages.) ` +
  `Choose clothes that suit the story's world, season and everyday life ` +
  `(for example "a mustard-yellow jumper and blue dungarees"), and repeat that same outfit phrase word for word inside EVERY imagePrompt, ` +
  `so the hero wears the same clothes on every page. ` +
  `Two exceptions are NOT optional, they are REQUIRED whenever the scene matches. ` +
  `(1) If the hero is in bed, under a blanket, falling asleep or asleep, the imagePrompt must say pyjamas — never the main outfit. ` +
  `(2) If the hero is out in rain or snow, the imagePrompt must add a coat and boots over the main outfit. ` +
  `(Measured 2026-12-03: offered as a permission rather than an obligation, the model dressed a child lying in bed with eyes closed in a ` +
  `jumper and dungarees, because repeating the main outfit everywhere was the simpler instruction to follow.) ` +
  `After such a scene return to the main outfit. ` +
  `Never invent a costume unrelated to the story: a child baking in a kitchen does not wear an adventurer's cloak.`;

// The two rules above ask the model to repeat a phrase inside twelve separate
// prose paragraphs, and measured over three runs on the same book it obeys
// erratically: the outfit reached 11 of 11 imagePrompts in one run and 0 of 12
// in the next, with nothing changed but the sampling. Where a schema is
// available the wizard therefore asks for the outfit and the hands as their own
// named fields and SPLICES them into the imagePrompt in code — see
// composeImagePrompt(). Filling a named slot is a thing the model does
// reliably; repeating itself twelve times is not. Template mode has no schema
// of ours (it lives in each DB skeleton) and keeps the prose rules above.
const OUTFIT_FIELD_RULE =
  `- "outfit" and "hands" are ENGLISH fields, always, exactly like imagePrompt, even when the story itself is in Hebrew. ` +
  `(Measured 2026-12-03, twice: left to its own judgement the model wrote the outfit in Hebrew to match the story, and the Hebrew ` +
  `went straight into the English illustration instruction — where Hebrew letters invite the illustrator to draw lettering, which is ` +
  `forbidden on every page. Write them in English even if every other field is Hebrew.)\n` +
  `- "outfit" (book level) is the ONE outfit the hero wears through the book. Choose clothes that suit the story's world, ` +
  `season and everyday life — for example "a mustard-yellow jumper and blue dungarees". Never a costume unrelated to the story: ` +
  `a child baking in a kitchen does not wear an adventurer's cloak.\n` +
  `- "outfit" on a PAGE is normally an empty string, meaning the hero wears the book outfit. Fill it only when the scene itself ` +
  `demands different clothes, and then it is REQUIRED, not optional: pyjamas whenever the hero is in bed, under a blanket, ` +
  `falling asleep or asleep; a coat and boots over the outfit out in rain or snow; a swimsuit in the sea. ` +
  `After such a scene the next page returns to an empty string. ` +
  `Do NOT write clothing inside imagePrompt — the outfit fields are the only place clothing belongs, and it is added to the ` +
  `illustration instruction for you.`;

const HANDS_FIELD_RULE =
  `- "hands" on every page completes the sentence "The hero's hands are ___". Name what they hold, touch or carry ` +
  `("holding the kite string tightly", "cradling the little fox", "pressing a cookie cutter into the dough"). ` +
  `If they hold nothing, write exactly "empty and relaxed". It is never blank. ` +
  `The reason is concrete: the illustrator is forbidden to invent props, so a hand left unassigned is drawn awkward or filled in — ` +
  `in an earlier test an unassigned hand was given an ice cream the story never mentioned. ` +
  `A passive page is where this matters most: lying, dreaming, waking and standing still all need the hands named.`;

// Splices the writer's two fields into the scene text, so the illustration
// instruction always carries both however the prose came out. Skips either one
// when the scene already says it, to avoid "...holding the kite string tightly
// as they laugh. The hero's hands are holding the kite string tightly."
function composeImagePrompt(scene, pageOutfit, hands) {
  let out = String(scene || "").trim();
  if (out && !/[.!?]$/.test(out)) out += ".";
  const outfit = String(pageOutfit || "").trim();
  if (outfit && !out.toLowerCase().includes(outfit.toLowerCase())) {
    out += ` The hero is wearing ${outfit}.`;
  }
  const h = String(hands || "").trim().replace(/^the hero's hands are\s+/i, "").replace(/\.$/, "");
  if (h && !out.toLowerCase().includes(h.toLowerCase())) {
    out += ` The hero's hands are ${h}.`;
  }
  return out;
}

// ── Rules shared by every style ─────────────────────────────────────────────
// These used to be copy-pasted into each STYLE_LOCK entry (NO_TEXT) or missing
// from all of them (IDENTITY_RULE). They are properties of the product, not of
// any one style, so they live here once and buildStyleLock() appends them to
// whichever style the customer chose. A style can no longer be added that
// quietly lacks one.
const NO_TEXT =
  " Absolutely NO text, NO letters, NO words, NO writing, NO signs with writing, NO labels, NO logos anywhere in the illustration. Any signs, books or papers in the scene must be blank.";

// Owner addition 2026-12-02 (LIFEBOOK_SPEC.md §1א): identity is the child's, not
// the photographed moment. Without this the model copied the crumbs, the stain
// and the exact momentary expression out of the reference and onto every page.
const IDENTITY_RULE =
  " Identity, not the photographed moment: take from the reference only the child's lasting features — face, eyes, hair, skin tone, apparent age, and permanent identifying marks such as freckles, dimples or a mole. Do NOT copy anything temporary from the reference: no food, no crumbs, no smudges, no stains on face or clothing, and not the momentary facial expression. The clothing is chosen by the scene, never copied from the reference.";

// Owner ruling 2026-12-02 — the closed scene. The model treats an unoccupied
// hand as a gap to fill and fills it: a test illustration handed the child an
// ice cream the scene never mentioned. An invented prop is not a small flaw in a
// personalised book — it puts food, a toy or an extra character into a child's
// own story that was never part of it, and on a printed page it cannot be undone.
// The hands clause is the half that does the work, and it has a counterpart in
// the story prompt: the writing model must always say what the hands are doing,
// so there is something for this rule to permit.
//
// Clarified 2026-12-08 by owner ruling, as part of the art-director stage. The
// rule was always meant to forbid UNPLANNED additions, and it still does — but
// read on its own, "contains ONLY what is described" invites an empty frame,
// and the empty frame is the complaint the director stage exists to answer:
// "the place is only a backdrop, there is no life in the background". So the
// line between planned and invented is now said out loud. Nothing is permitted
// here that was not permitted before: a background crowd written into the scene
// has always been "described".
const NO_EXTRAS =
  " Closed scene: the illustration contains ONLY the characters, objects and setting described in the scene below. Do NOT invent or add any prop, food, sweets, snack, drink, toy, balloon, animal or extra character that the scene does not describe. The child's hands hold nothing except what the scene explicitly names. This forbids INVENTION, not richness: everything the scene below does describe — including people, children or animals in the background and the detail of the place — must be drawn, fully and with life. A described world is required; an undescribed addition is forbidden.";

// ── One style for every face in the frame ───────────────────────────────────
// Owner ruling 2026-12-08, after the two test books. The finding was NOT what
// was expected: the split is not confined to close-ups. In book 411e67a3 it is
// visible on pages 2, 5, 8, 10 and 11 and in book 40ab126a on 6, 7 and 11 —
// the mother rendered as full Pixar (huge eyes, tiny nose, smoothed face) while
// the hero's face is rendered far more realistically, the two of them side by
// side at the same distance from the camera.
//
// The cause is structural, which is why no camera rule can fix it: the hero's
// face comes from images.edit on a PHOTOGRAPH, every other face comes from the
// style words alone. Nothing in any prompt ever said the two must meet. And the
// declared framing does not predict it — page 10 of 411e67a3 was declared
// "Wide establishing shot" and rendered with a large near-photographic face,
// while page 3 of 40ab126a was declared "Close-up" and rendered as a
// consistent-style two-shot. Limiting close-ups would have missed it entirely.
//
// TWO DIRECTIONS, by owner ruling, because the fix is not "make the hero less
// real" — it is "one rendering level per frame", and which level depends on the
// style the customer bought:
//   - drawn styles      → the hero is drawn at the OTHERS' level of stylisation;
//   - "בדיוק כמו בתמונה" → the others are rendered at the HERO'S level of realism.
// The second direction matters as much as the first: in the realistic style a
// Pixar mother standing beside a lifelike child is the identical defect with
// the sign flipped.
//
// This is NOT a relaxation of law 1. It is the scandi ruling of 2026-12-02 —
// "the style decides how the face is drawn; the reference decides which child
// it is" — generalised from one style to all five, exactly as it is written in
// LIFEBOOK_SPEC.md §1א. Identity is still required in full; it is measured in
// the FEATURES (face shape, eye shape and colour, hair, skin tone, apparent
// age, permanent marks), not in the level of photographic realism.
const STYLE_UNIFORMITY_DRAWN =
  " ONE single drawing style for every face in the frame. Draw the hero's face at exactly the same" +
  " level of stylisation as every other character in the illustration — the same degree of" +
  " simplification, the same shading, the same eye rendering, the same skin treatment. The hero's" +
  " face must never be more photographic, more realistically lit or more finely detailed than the" +
  " faces beside it; a parent and a child standing together must look as though one artist drew" +
  " both. The reference photograph decides WHICH child this is — face shape, eye shape and colour," +
  " hair colour, texture, length and style, skin tone, apparent age, and permanent identifying" +
  " marks such as freckles, dimples, glasses or a mole — and within this drawing style the child" +
  " must still be recognised immediately as that child. The style decides HOW the face is drawn;" +
  " the reference decides WHICH child it is. Identity lives in the features, not in the level of" +
  " realism.";

const STYLE_UNIFORMITY_REAL =
  " ONE single level of realism for every face in the frame. Every other character — parent," +
  " sibling, friend, teacher, neighbour — is rendered with the same lifelike, true-to-life detail" +
  " as the hero: real skin, real hair texture, natural human eye size and facial proportions," +
  " lit by the same light. No character beside the hero may be drawn as a stylised or cartoon" +
  " figure with enlarged eyes, a shrunken nose or a smoothed face. The hero is the only one whose" +
  " likeness comes from the reference photograph; everyone else is invented — but invented at the" +
  " same level of realism, so that one artist appears to have rendered the whole frame.";

// STYLE_LOCK strings — approved by the owner's eye, 2026-12-02, against the
// reference photo and the fictional stand-in at 1024×1536. Do not soften or
// change. Each entry is the STYLE ONLY; the shared rules above are appended.
// 2026-12-15 (owner ruling 3): fantasy v2 approved by eye; watercolor swept
// with the same cure; the old "exactly as in the reference photo" sentence
// survives ONLY in truetophoto, where photographic likeness IS the style.
const STYLE_LOCK = {
  watercolor:
    // Version 2, 2026-12-15 — same sweep as fantasy (owner order: all five
    // styles clean of the old photo-pointer phrasing). The old ending "exactly
    // as in the reference photo" is the sentence the model obeys over the
    // style; replaced with the scandi/fantasy cure.
    "A soft watercolor children's storybook illustration, gentle hand-painted " +
    "style with visible watercolor textures, soft muted colors, consistent " +
    "character design. " +
    "Draw the child's face in this same hand-painted watercolor style: painted features, " +
    "soft watercolor shading, NO photographic rendering of the face, NO realistic skin " +
    "detail. Within that watercolor style the child must still be recognised immediately " +
    "as the child in the reference — same hair colour, texture, length and style, same " +
    "skin tone, same overall face shape and the same apparent age. The style decides how " +
    "the face is drawn; the reference decides which child it is. " +
    "Hand-painted watercolor look, NOT 3D, NOT photorealistic, NOT a photo.",
  soft3d:
    // Opens on the SCENE, not on the child. "Transform this into a character"
    // read as an instruction to convert the reference portrait into a figure,
    // which pulled almost every page toward a portrait crop regardless of the
    // framing the story asked for. Measured on a 12-page test book against an
    // otherwise identical control: framing compliance 8/12 → 9/12, with no
    // change to character identity. See LIFEBOOK_SPEC.md §3 "היסטוריה".
    //
    // The "stylised animated-character proportions" sentence is the 2026-12-02
    // addition (pilot arm "pixar B", chosen by eye over A and C). A was the live
    // string and rendered a near-photographic child in a 3D-lit room; the
    // proportions sentence is what makes it read as a drawn character. Arm C,
    // which also removed the lens cues, was rejected. Note that the lens cues
    // kept here — "cinematic studio lighting", "depth of field" — are the exact
    // suspects in the open print-brightness card; the test book measures them.
    "Illustrate the scene described below as a frame from a high-quality 3D animated movie. " +
    "The child described in the reference appears within the scene; the scene, not the child, " +
    "decides the framing. " +
    "Glossy smooth 3D surfaces, big expressive eyes, soft cinematic studio lighting, " +
    "subsurface scattering on the skin, depth of field, looks like a frame from a " +
    "high-quality animated movie. " +
    "Stylised animated-character proportions: the head is noticeably larger relative to the " +
    "body than in life, rounded soft forms, short limbs, and large glossy reflective eyes with " +
    "visible highlights — a drawn animated character, not a real child. " +
    "NOT a painting, NOT watercolor, NOT a photo. " +
    "Keep the child's facial identity, features and hairstyle from the reference.",
  fantasy:
    // Version 2, approved 2026-12-15 — the scandi cure applied to fantasy.
    // Version 1 ended "keep the child's face... exactly as in the reference
    // photo", and the model obeyed that over the style: a photographically
    // rendered face inside a painterly scene. Same ruling as scandi: the STYLE
    // decides how the face is drawn, the REFERENCE decides which child it is.
    "A magical fantasy children's storybook illustration: enchanted glowing atmosphere, " +
    "sparkles and soft golden magical light, rich jewel-tone colors, dreamy painterly " +
    "rendering with visible brushwork, consistent character design. " +
    "Draw the child's face in this same painterly fantasy style: painted features, soft " +
    "brushwork shading, NO photographic rendering of the face, NO realistic skin detail. " +
    "Within that painterly style the child must still be recognised immediately as the child " +
    "in the reference — same hair colour, texture, length and style, same skin tone, same " +
    "overall face shape and the same apparent age. The style decides how the face is drawn; " +
    "the reference decides which child it is. " +
    "NOT 3D render, NOT photorealistic, NOT a photo.",
  scandi:
    // Version 2, approved by eye 2026-12-02. Version 1 ended "keep the child's
    // face exactly as in the reference photo", and the model obeyed that over
    // the style: a photographically rendered face sat inside a flat minimal
    // scene, and the style was only on the background. The ruling: the STYLE
    // decides how the face is drawn, the REFERENCE decides which child it is.
    "A minimal Scandinavian children\u0027s book illustration, clean simple shapes, soft muted " +
    "pastel palette, generous white space, flat gentle textures, subtle grain, modern nordic " +
    "picture-book style, consistent character design. " +
    "Draw the child\u0027s face in this same simple minimal style: simplified features, flat " +
    "gentle shading, NO photographic rendering of the face, NO realistic skin detail. " +
    "Within that simple style the child must still be recognised immediately as the child in " +
    "the reference — same hair colour, texture, length and style, same skin tone, same overall " +
    "face shape and the same apparent age. The style decides how the face is drawn; the " +
    "reference decides which child it is. NOT 3D, NOT photorealistic, NOT a photo.",
  // Fifth style, new 2026-12-02 — "בדיוק כמו בתמונה" on the site. The one style
  // where the likeness itself is the point. It is still an illustration, not a
  // retouched snapshot: the world around the child stays a storybook world,
  // which is the line between this and a photo print.
  truetophoto:
    "A lifelike, near-photographic children\u0027s storybook illustration. Render the child with " +
    "true-to-life detail and a likeness faithful to the reference — natural skin, natural hair " +
    "texture, fine realistic detail — lit by soft, gentle, flattering light in a warm colour " +
    "palette. The world around the child is a children\u0027s-book world: magical, richly " +
    "detailed, storybook set design with depth and atmosphere — NOT an everyday snapshot, NOT a " +
    "casual phone picture, NOT a studio portrait. Keep the child\u0027s face, age, features and " +
    "identity exactly as in the reference photo, identical across every illustration.",
};

// ── Language separation ─────────────────────────────────────────────────────
// A Hebrew book asks one model to fill two fields in two different languages in
// the same JSON — story text in Hebrew, imagePrompt in English — and the model
// sometimes lets one bleed into the other ("...הוא יכול conquer the world").
// This rule states the separation as the rule itself rather than as an aside.
//
// It deliberately contains no Latin story vocabulary. The previous wording
// illustrated the rule with the very word it was forbidding, and a book was
// then found containing exactly that word — a negative example is still an
// example. Only the JSON field names appear in Latin, and they must.
const HEBREW_LANGUAGE_RULE =
  'כתוב את כל הסיפור בעברית בלבד. חוק הפרדת שפות, והוא חוק ברזל: השדות "title", "subtitle" ו-"text" ' +
  'נכתבים בעברית בלבד, ואסור שתופיע בהם ולו אות לטינית אחת. מילה לועזית או שם לועזי — כתוב אותם בתעתיק עברי. ' +
  'השדה "imagePrompt" הוא היחיד שנכתב באנגלית, תמיד. שני סוגי השדות יושבים באותו JSON אך בשתי שפות שונות — ' +
  'לעולם אל תערבב ביניהם.';

// Latin words inside text a Hebrew-reading customer will see. The child's own
// name is allowed through: a parent who types their child's name in Latin has
// not made a mistake, and their book must never be judged a failure for it.
function findLatinIntrusions(text, allowedWords = []) {
  const words = String(text || "").match(/[A-Za-z]+(?:['\u2019][A-Za-z]+)?/g) || [];
  const allowed = new Set(allowedWords.filter(Boolean).map(w => w.toLowerCase()));
  return words.filter(w => !allowed.has(w.toLowerCase()));
}

const STYLE_NAME_MAP = {
  "soft storybook": "watercolor",
  "watercolor": "watercolor",
  "pixar 3d": "soft3d",
  "soft3d": "soft3d",
  "magical fantasy": "fantasy",
  "fantasy": "fantasy",
  "minimal scandinavian": "scandi",
  "scandi": "scandi",
  // The wizard sends the Hebrew name for the fifth style, since it has no
  // English product name — it is the only style named in Hebrew only.
  "true to photo": "truetophoto",
  "truetophoto": "truetophoto",
  "\u05d1\u05d3\u05d9\u05d5\u05e7 \u05db\u05de\u05d5 \u05d1\u05ea\u05de\u05d5\u05e0\u05d4": "truetophoto",
};

function buildStyleLock(illustrationStyleKey) {
  const raw = (illustrationStyleKey || "").toLowerCase().trim();
  const key = STYLE_NAME_MAP[raw] || raw;
  const style = STYLE_LOCK[key] || STYLE_LOCK.watercolor;
  // The uniformity rule branches on the ONLY style where the realism is the
  // product. An unknown key falls back to watercolor above, so it correctly
  // lands in the drawn branch here too.
  const uniformity = key === "truetophoto" ? STYLE_UNIFORMITY_REAL : STYLE_UNIFORMITY_DRAWN;
  return `${style}${NO_TEXT}${IDENTITY_RULE}${NO_EXTRAS}${uniformity}`;
}

// Replace words that tend to trigger the safety filter on child images
function softenPrompt(prompt) {
  return prompt
    .replace(/\bfight(ing|s)?\b/gi, "adventures bravely")
    .replace(/\battack(ing|s|ed)?\b/gi, "faces")
    .replace(/\bstabb(ing|s|ed)?\b/gi, "pointing")
    .replace(/\bkill(ing|s|ed)?\b/gi, "overcomes")
    .replace(/\bdanger\b/gi, "challenge")
    .replace(/\bscream(ing|s|ed)?\b/gi, "calls out")
    .replace(/\bblood\b/gi, "red berries")
    .replace(/\bweapon(s)?\b/gi, "magical tool")
    // dad-hero / family scenes — avoid physical contact phrasing that triggers safety filter
    .replace(/\bembrac(ing|es?|ed)\b/gi, "warmly holding close")
    .replace(/\bhugg(ing|s|ed)\b/gi, "warmly holding close")
    .replace(/\bhug\b/gi, "warm moment with")
    .replace(/\bholding the child\b/gi, "close beside the child")
    .replace(/\bruns? to\b/gi, "rushes happily toward")
    .replace(/\brunning to\b/gi, "rushing happily toward")
    .replace(/\bkiss(es|ing|ed)?\b/gi, "smiles warmly at")
    .replace(/\bcarr(ies|ying|ied)\b/gi, "walks lovingly with")
    // child/person descriptors — replace to avoid real-minor detection in image-edit pipeline
    .replace(/\bthe child\b/gi, "the young storybook hero")
    .replace(/\bthe boy\b/gi, "the young storybook hero")
    .replace(/\bthe girl\b/gi, "the young storybook heroine")
    .replace(/\ba boy\b/gi, "a young storybook hero")
    .replace(/\ba girl\b/gi, "a young storybook heroine")
    .replace(/\byoung boy\b/gi, "young storybook hero")
    .replace(/\byoung girl\b/gi, "young storybook heroine")
    .replace(/\bthe kid\b/gi, "the young storybook hero")
    .replace(/\btoddler\b/gi, "young storybook character");
}

// Image-to-image generation using openai.images.edit
// referenceBuffer: Buffer of the cropped photo (PNG/JPEG)
// scenePrompt: STYLE_LOCK + scene description + "Portrait orientation."
// Rate-limit rule and wait live in ratelimit.js so a test can exercise the
// live rule rather than a re-typed copy of it.
async function generatePageImageV2(referenceBuffer, scenePrompt, attempt = 0, rateAttempt = 0) {
  const isSafety = (msg) =>
    typeof msg === "string" &&
    (msg.includes("safety system") || msg.includes("content_policy") || msg.includes("rejected") || msg.includes("moderation_blocked"));

  // Spend gate (owner mandate 2026-12-16). This function recurses for its
  // retries, so the gate and the ledger see EVERY attempt, not every page: a
  // book that crosses the dollar cap mid-run is stopped at the next attempt,
  // which is the hard stop the mandate asks for. A successful attempt records
  // the measured image cost; a failed one records the call with dollars=0 (a
  // refusal bills input tokens only — a rounding error next to the output).
  await assertSpendAllowed("image");
  try {
    const imageFile = await toFile(referenceBuffer, "reference.png", { type: "image/png" });
    const resp = await openai.images.edit({
      model:   IMAGE_MODEL,
      image:   imageFile,
      prompt:  scenePrompt,
      size:    "1024x1536",
      quality: "high",
    });
    await recordSpend("image", { dollars: MEASURED_IMAGE_COST });
    return resp;
  } catch (err) {
    await recordSpend("image", { dollars: 0 });
    // Rate limit first: it is not a safety refusal and must not consume the
    // generic error budget, because the prompt is fine and only time will fix
    // it. Its own counter, so a throttled book waits instead of failing.
    if (isRateLimit(err)) {
      if (rateAttempt < RATE_LIMIT_MAX_ATTEMPTS) {
        const waitMs = rateLimitWaitMs(err, rateAttempt);
        console.warn(`[image-edit] rate limited (429) — waiting ${Math.round(waitMs/1000)}s then retrying (rate attempt ${rateAttempt+1}/${RATE_LIMIT_MAX_ATTEMPTS})`);
        await new Promise(r => setTimeout(r, waitMs));
        return generatePageImageV2(referenceBuffer, scenePrompt, attempt, rateAttempt + 1);
      }
      console.error(`[image-edit] still rate limited after ${RATE_LIMIT_MAX_ATTEMPTS} waits — giving up on this attempt`);
      throw err;
    }
    if (isSafety(err?.message) && attempt < 2) {
      console.warn(`[image-edit] Safety filter triggered (attempt ${attempt+1}), retrying with softened prompt`);
      return generatePageImageV2(referenceBuffer, softenPrompt(scenePrompt), attempt + 1, rateAttempt);
    }
    if (!isSafety(err?.message) && attempt < 3) {
      await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
      return generatePageImageV2(referenceBuffer, scenePrompt, attempt + 1, rateAttempt);
    }
    throw err;
  }
}

// Illustration style keys → full prompt descriptions (no brand names)
const STYLE_DESCRIPTIONS = {
  watercolor: "Soft Storybook watercolor illustration, warm hand-painted textures, gentle pencil outlines, delicate transparent washes, storybook warmth",
  soft3d:     "soft 3D rendered children's illustration, modern animated film style, rounded friendly character, large expressive eyes, warm cinematic lighting, smooth volumes, gentle colors",
  fantasy:    "magical fantasy children's illustration, enchanted glowing atmosphere, sparkles and soft golden light, rich jewel-tone colors, dreamy painterly rendering",
  scandi:     "minimal Scandinavian children's illustration, clean simple shapes, soft muted pastel palette, generous white space, flat gentle textures, modern nordic picture-book style",
  truetophoto: "lifelike, near-photographic children's storybook illustration, true-to-life detail, soft gentle flattering light, warm colour palette, magical richly detailed storybook world around the child",
};
function resolveStyle(raw) {
  const norm = (raw || "").toLowerCase().trim();
  const key = (typeof STYLE_NAME_MAP !== "undefined" && STYLE_NAME_MAP[norm]) || norm;
  return STYLE_DESCRIPTIONS[key] || sanitizeBrandTerms(raw) || STYLE_DESCRIPTIONS.watercolor;
}

const resend = new Resend(process.env.RESEND_API_KEY);

// The sender address of EVERY outgoing email — owner mandate 2026-12-16.
// lifebooksil.com was cancelled with the business (2026-12-01), so a sender
// built on it is a mail that may never arrive. For the private period the
// default is Resend's own onboarding domain, which needs no DNS at all; at
// launch the new domain goes into EMAIL_FROM in .env and nothing in the code
// changes. One constant, used by all nine send sites — a second hardcoded
// sender anywhere below is a regression.
const EMAIL_FROM = process.env.EMAIL_FROM || "Lifebook <onboarding@resend.dev>";

// ─── Admin Auth ───────────────────────────────────────────────────────────────
const ADMIN_USERNAME      = process.env.ADMIN_USERNAME      || "";
const ADMIN_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH || "";
const ADMIN_JWT_SECRET    = process.env.ADMIN_JWT_SECRET    || "";

if (!ADMIN_JWT_SECRET) {
  console.warn("⚠️  ADMIN_JWT_SECRET is not set — admin endpoints will be disabled");
}

// In-memory rate limiter: max 5 failed attempts per IP within 15 minutes
const loginAttempts = new Map(); // ip → { count, firstAttempt }
const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_WINDOW_MS    = 15 * 60 * 1000;

function checkLoginRateLimit(ip) {
  const now   = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || (now - entry.firstAttempt) > LOGIN_WINDOW_MS) {
    loginAttempts.set(ip, { count: 1, firstAttempt: now });
    return { blocked: false };
  }
  if (entry.count >= LOGIN_MAX_ATTEMPTS) {
    const retryAfterSec = Math.ceil((LOGIN_WINDOW_MS - (now - entry.firstAttempt)) / 1000);
    return { blocked: true, retryAfterSec };
  }
  entry.count++;
  return { blocked: false };
}

function resetLoginRateLimit(ip) {
  loginAttempts.delete(ip);
}

function requireAdminAuth(req, res, next) {
  if (!ADMIN_JWT_SECRET) {
    return res.status(503).json({ error: "Admin not configured" });
  }
  const auth  = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Missing token" });
  try {
    req.adminUser = jwt.verify(token, ADMIN_JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

// ─── Utilities ────────────────────────────────────────────────────────────────
function safeJsonParse(raw, fallback = {}) {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function sanitizeBrandTerms(text = "") {
  return String(text)
    .replaceAll(/\bBatman\b/gi, "superhero")
    .replaceAll(/\bIron\s*Man\b/gi, "red superhero")
    .replaceAll(/\bMarvel\b/gi, "comic-style")
    .replaceAll(/\bDisney\b/gi, "storybook")
    .replaceAll(/\bPixar\b/gi, "3D animated")
    .replaceAll(/\bSuperman\b/gi, "heroic")
    .replaceAll(/\bSpider[- ]?Man\b/gi, "web hero")
    .replaceAll(/\bFrozen\b/gi, "snowy fantasy")
    .replaceAll(/\bMickey\b/gi, "cartoon mouse")
    .replaceAll(/\bMinnie\b/gi, "cartoon character");
}

function sanitizeStoryPayload(obj = {}) {
  return {
    ...obj,
    childName:          sanitizeBrandTerms(obj.childName || ""),
    storyIdea:          sanitizeBrandTerms(obj.storyIdea || ""),
    // Do NOT run sanitizeBrandTerms on illustrationStyle — it corrupts style keys like
    // "Pixar 3D" → "3D animated 3D" which then fail to match STYLE_NAME_MAP → wrong style.
    // Style keys are resolved via STYLE_NAME_MAP + STYLE_LOCK so brand names never reach AI prompts.
    illustrationStyle:  obj.illustrationStyle || "",
    croppedPhoto:       obj.croppedPhoto  || "",
    originalPhoto:      obj.originalPhoto || ""
  };
}

// ── Law 1.3 filter ───────────────────────────────────────────────────────────
// Moved to law1.js on 2026-12-07, with the owner's scope fix (the filter is
// about the CHILD, not about the mother) and the truncation fix. It lives in a
// module so tools/dump-appearance-filter.mjs can IMPORT the live filter;
// importing server.js would start a listening server, and the old way of
// testing it — slicing the lines out with sed — tested a copy.
function sanitizeImagePrompt(text = "", where = "") {
  const base = sanitizeBrandTerms(text)
    .replaceAll(/\blogo\b/gi,      "symbol")
    .replaceAll(/\bbrand\b/gi,     "design")
    .replaceAll(/\btrademark\b/gi, "graphic detail");
  const { text: clean, removed, spared } = stripAppearanceWords(base);
  if (removed.length) {
    console.warn(`law 1.3 filter${where ? ` [${where}]` : ""}: stripped ${removed.length} appearance phrase(s) — ${removed.join(" | ")}`);
  }
  // Reported, not silent. A phrase this filter decided NOT to delete is a
  // judgement it made about who the sentence is describing, and a wrong
  // judgement here is a law 1.3 breach. It goes in the log either way.
  if (spared.length) {
    console.warn(`law 1.3 filter${where ? ` [${where}]` : ""}: kept ${spared.length} appearance phrase(s) for a non-hero — ${spared.join(" | ")}`);
  }
  // A truncation reaching an illustrator is the defect this fix exists to kill,
  // so it is detected rather than trusted. Loud, and the page still goes out:
  // the prompt is readable, and a hard stop here would fail books on a cleanup
  // bug rather than on a law.
  const broken = findTruncation(clean);
  if (broken.length) {
    console.error(`law 1.3 filter${where ? ` [${where}]` : ""}: TRUNCATION left behind — ${broken.join(" | ")} — in: ${clean}`);
  }
  return clean;
}

// buildCharacterPromptCore() was deleted here on 2026-12-02 (owner ruling, law
// 1.3). It assembled the child's appearance into a text block — "HAIR (exact)",
// "SKIN TONE (exact)", "EYES (exact)", "FACE SHAPE (exact)", "Age appearance" —
// and that block was fed to the writing model, which then echoed the words into
// the imagePrompts the edit call uses verbatim. Measured in production: 5 of the
// 60 imagePrompts across the surviving books carried appearance words, e.g. book
// 386 page 0 asking for "a cheerful toddler with curly dark hair" while the DNA
// said hair="curly, dark" — two descriptions of one child, competing.
//
// The intention behind it was right: the child must be identical on every page.
// The mechanism was wrong. Consistency comes from sending the same reference
// photograph to images.edit for every page and the cover — which is what the
// pipeline now does — not from describing her and hoping two models agree.
// Nothing replaces it. The photograph is the description.

// normalizeImageToBase64 moved to law2.js (2026-12-16) — the single funnel
// every returned image passes through now measures the actual pixels and
// refuses anything that is not exact 2:3 portrait. It lives there so
// tools/law2-proof.mjs can exercise the very function the pipeline runs.

// ─── Supabase Storage helper ──────────────────────────────────────────────────
// Uploads a base64 image to Supabase Storage bucket "book-images".
// Returns the public URL, or throws on error.
// Path structure: {bookId}/cover.jpg, {bookId}/page-0.jpg, etc.
async function uploadImageToStorage(bookId, imageName, base64data) {
  if (!base64data) return null;

  // Strip data URL prefix (data:image/jpeg;base64,...)
  const base64Clean = base64data.replace(/^data:image\/\w+;base64,/, "");
  const buffer = Buffer.from(base64Clean, "base64");
  const filePath = `${bookId}/${imageName}`;

  const { error: uploadError } = await supabase.storage
    .from("book-images")
    .upload(filePath, buffer, {
      contentType: "image/jpeg",
      upsert: true   // overwrite if re-generating
    });

  if (uploadError) throw uploadError;

  const { data: urlData } = supabase.storage
    .from("book-images")
    .getPublicUrl(filePath);

  return urlData.publicUrl;
}

// Uploads a local PDF file to Supabase Storage bucket "book-images".
// Used to give the admin page a link to review print PDFs before approval.
// Path: {bookId}/print/{name}.pdf. Returns the public URL, or throws.
async function uploadPdfToStorage(bookId, name, localPath) {
  const buffer = fs.readFileSync(localPath);
  const filePath = `${bookId}/print/${name}.pdf`;
  const { error: uploadError } = await supabase.storage
    .from("book-images")
    .upload(filePath, buffer, { contentType: "application/pdf", upsert: true });
  if (uploadError) throw uploadError;
  const { data: urlData } = supabase.storage
    .from("book-images")
    .getPublicUrl(filePath);
  return urlData.publicUrl;
}

// Download a stored PDF back to a local temp file. Used by the approval flow so
// Bookpod receives the exact bytes the owner reviewed — never a fresh render.
async function downloadPdfToTemp(url, filename) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to download approved PDF (HTTP ${res.status}) from ${url}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lifebook-print-"));
  const filePath = path.join(dir, filename);
  fs.writeFileSync(filePath, buffer);
  return filePath;
}

// ─── DB helpers ───────────────────────────────────────────────────────────────
function dbRowToBook(row) {
  if (!row) return null;
  return {
    bookId:           row.book_id,
    childName:        row.child_name        || "",
    // Owner ruling 2026-12-15 (titles, solution א): childName is the FIRST
    // name — the one the story and title use, exactly as typed. The full name
    // is kept for the record and the future dedication screen, and must never
    // reach a writing or image model.
    childFullName:    row.child_full_name   || "",
    childAge:         row.child_age         || "",
    childGender:      row.child_gender      || "",
    storyIdea:        row.story_idea        || "",
    illustrationStyle:row.illustration_style|| "",
    croppedPhoto:     row.cropped_photo     || "",
    originalPhoto:    row.original_photo    || "",
    customerEmail:    row.customer_email    || "",
    language:         row.language          || "he",
    characterReference: row.character_reference || null,
    generatedBook:    row.generated_book    || null,
    coverImage:       row.cover_image       || null,
    previewImages:    row.preview_images    || [],
    fullImages:       row.full_images       || [],
    selectedFormat:   row.selected_format   || "digital",
    selectedPrice:    row.selected_price    || 79,
    paymentStatus:    row.payment_status    || "pending",
    purchaseUnlocked: row.purchase_unlocked === true,
    stripeSessionId:  row.stripe_session_id || null,
    createdAt:        row.created_at        || null,
    updatedAt:        row.updated_at        || null
  };
}

function patchToDbFields(patch = {}) {
  const dbPatch = {};
  if ("childName"          in patch) dbPatch.child_name          = patch.childName;
  if ("childFullName"      in patch) dbPatch.child_full_name     = patch.childFullName;
  if ("childAge"           in patch) dbPatch.child_age           = patch.childAge;
  if ("childGender"        in patch) dbPatch.child_gender        = patch.childGender;
  if ("storyIdea"          in patch) dbPatch.story_idea          = patch.storyIdea;
  if ("illustrationStyle"  in patch) dbPatch.illustration_style  = patch.illustrationStyle;
  if ("croppedPhoto"       in patch) dbPatch.cropped_photo       = patch.croppedPhoto;
  if ("originalPhoto"      in patch) dbPatch.original_photo      = patch.originalPhoto;
  if ("customerEmail"      in patch) dbPatch.customer_email      = patch.customerEmail;
  if ("language"           in patch) dbPatch.language             = patch.language;
  if ("characterReference" in patch) dbPatch.character_reference = patch.characterReference;
  if ("generatedBook"      in patch) dbPatch.generated_book      = patch.generatedBook;
  if ("coverImage"         in patch) dbPatch.cover_image         = patch.coverImage;
  if ("previewImages"      in patch) dbPatch.preview_images      = patch.previewImages;
  if ("fullImages"         in patch) dbPatch.full_images         = patch.fullImages;
  if ("selectedFormat"     in patch) dbPatch.selected_format     = patch.selectedFormat;
  if ("selectedPrice"      in patch) dbPatch.selected_price      = patch.selectedPrice;
  if ("paymentStatus"      in patch) dbPatch.payment_status      = patch.paymentStatus;
  if ("purchaseUnlocked"   in patch) dbPatch.purchase_unlocked   = patch.purchaseUnlocked;
  if ("stripeSessionId"    in patch) dbPatch.stripe_session_id   = patch.stripeSessionId;
  dbPatch.updated_at = new Date().toISOString();
  return dbPatch;
}

async function insertBook(book) {
  const { error } = await supabase
    .from("books")
    .insert({
      book_id:            book.bookId,
      child_name:         book.childName,
      child_full_name:    book.childFullName || "",
      child_age:          book.childAge,
      child_gender:       book.childGender,
      story_idea:         book.storyIdea,
      illustration_style: book.illustrationStyle,
      cropped_photo:      book.croppedPhoto,
      original_photo:     book.originalPhoto,
      customer_email:     book.customerEmail || "",
      language:           book.language || "he",
      character_reference:book.characterReference,
      generated_book:     book.generatedBook,
      cover_image:        book.coverImage,
      preview_images:     book.previewImages,
      full_images:        book.fullImages,
      selected_format:    book.selectedFormat,
      selected_price:     book.selectedPrice,
      payment_status:     book.paymentStatus,
      purchase_unlocked:  book.purchaseUnlocked,
      stripe_session_id:  book.stripeSessionId
    });
  if (error) throw error;
  return book;
}

async function getBook(bookId) {
  const { data, error } = await supabase
    .from("books")
    .select("*")
    .eq("book_id", bookId)
    .maybeSingle();
  if (error) throw error;
  return dbRowToBook(data);
}

// Lightweight fetch — excludes large image columns.
// Use for polling endpoints where image data is not needed.
// Full image columns are now URLs in Storage (small), but legacy rows may have base64 blobs.
async function getBookLight(bookId) {
  const { data, error } = await supabase
    .from("books")
    .select([
      "book_id", "child_name", "child_full_name", "child_age", "child_gender",
      "story_idea", "illustration_style", "customer_email",
      "character_reference", "generated_book",
      "selected_format", "selected_price",
      "payment_status", "purchase_unlocked",
      "stripe_session_id", "created_at", "updated_at"
    ].join(", "))
    .eq("book_id", bookId)
    .maybeSingle();
  if (error) throw error;
  return dbRowToBook(data);
}

// The memory behind "do not draw the same skeleton twice in a row" (owner
// ruling 2026-12-08: it lives in the DATABASE, not in a local file, because the
// engine will move back to a server).
//
// It reads the draw out of generated_book with a JSON selector, so the big
// column is never pulled over the wire — the same reason getBookLight exists.
// The draw is stored inside generated_book beside law3Record rather than in a
// column of its own: a new column needs a migration in the Supabase dashboard,
// and a memory that only works after somebody clicks something is a memory that
// will be missing on the first book after the move.
//
// Failure returns an empty memory and says so. A draw with no memory is still a
// draw — it just cannot avoid the last few books — and that is far better than
// failing a customer's book over a variety nicety.
async function recentVarietyDraws(limit = 6) {
  try {
    const { data, error } = await supabase
      .from("books")
      .select("book_id, created_at, generated_book->varietyDraw")
      .order("created_at", { ascending: false })
      .limit(limit * 4); // most rows have no draw yet; over-fetch, then filter
    if (error) throw error;
    return (data || [])
      .map(r => r.varietyDraw)
      .filter(d => d && typeof d === "object")
      .slice(0, limit);
  } catch (e) {
    console.warn(`variety: could not read recent draws (${e.message}) — drawing without memory`);
    return [];
  }
}

async function updateBook(bookId, patch) {
  const dbPatch = patchToDbFields(patch);
  const { data, error } = await supabase
    .from("books")
    .update(dbPatch)
    .eq("book_id", bookId)
    .select()
    .maybeSingle();
  if (error) throw error;
  return dbRowToBook(data);
}

// Lightweight update — NO .select() — safe for large image data
async function updateBookField(bookId, patch) {
  const dbPatch = patchToDbFields(patch);
  const { error } = await supabase
    .from("books")
    .update(dbPatch)
    .eq("book_id", bookId);
  if (error) throw error;
}

// ─── Atomic unlock claim — owner ruling 2026-12-15 (group א) ─────────────────
// Exactly ONE caller per book may win the unlock. The .eq("purchase_unlocked",
// false) filter makes the UPDATE conditional inside Postgres itself: two
// parallel unlocks race on the same row, Postgres serializes them with its row
// lock, the first sets the flag, the second matches zero rows. The winner —
// and only the winner — sends the two emails. A replay (same order fired
// twice, or a second format bought later) loses the claim and sends nothing.
//
// .select("book_id") is deliberate and narrow: it returns ONLY the key, never
// an image column, so the "no .select() on large data" rule is not violated —
// that rule exists because SELECT dragged 20MB base64 rows back; one uuid
// does not.
//
// Returns true iff THIS call flipped the book from locked to unlocked.
async function claimUnlock(bookId, extraPatch = {}) {
  const dbPatch = patchToDbFields({
    paymentStatus:    "paid",
    purchaseUnlocked: true,
    ...extraPatch,
  });
  const { data, error } = await supabase
    .from("books")
    .update(dbPatch)
    .eq("book_id", bookId)
    .eq("purchase_unlocked", false)
    .select("book_id");
  if (error) throw error;
  return (data || []).length === 1;
}

// ─── Generation status — supreme illustration law 1.2 ───────────────────────
// A book is "complete" only when every illustration exists, cover included.
// Replaces fixed-bug #48, which tolerated up to 2 missing images and emailed
// the book as ready anyway (owner ruling 2026-12-02: a book without all its
// illustrations is a failed book).
//
// The status lives INSIDE the existing generated_book JSONB — no new column.
// Reasons: Supabase is on the free plan and no migration is wanted; and
// generatedBook already reaches the frontend through GET /api/books/:id, so
// delivery.html can show the customer a respectful message with no new API.
// Keys written: generationStatus ("complete" | "failed"), failedPages (array
// of page indexes, plus the string "cover"), generationFailedAt (ISO).
async function setGenerationStatus(bookId, generatedBook, patch) {
  const next = { ...(generatedBook || {}), ...patch };
  await updateBookField(bookId, { generatedBook: next });
  return next;
}

// A failed book must be impossible to miss. In private local mode there is no
// admin station and no paid alerting vendor, so "loud" means two things: a
// delimited block in the log that no eye scrolls past, and the row the
// monitoring tool reads (tools/book-monitor.cjs reads generationStatus).
// If a Resend key happens to be configured, the owner also gets a mail — but
// the log block is the guarantee, not the mail.
// The one place that answers "may this book be sent to the customer?".
// All four payment webhooks used to answer it themselves with
// `readyCount >= pages.length - 2`, i.e. a book missing up to 2 illustrations
// was emailed as ready (fixed-bug #48). Under law 1.2 that is a failed book, so
// the threshold is gone: every page image AND the cover must exist.
function missingIllustrations(book) {
  const pages  = book?.generatedBook?.pages || [];
  const images = book?.fullImages || [];
  const missing = [];
  if (!book?.coverImage) missing.push("cover");
  for (let i = 0; i < pages.length; i++) if (!images[i]) missing.push(i);
  if (!pages.length) missing.push("story");
  return missing;
}

async function alertOwnerBookFailed(bookId, childName, missing, reason) {
  const lines = [
    `bookId      ${bookId}`,
    `child       ${childName || "(unknown)"}`,
    `missing     ${missing.length ? missing.join(", ") : "(none listed)"}`,
    `reason      ${reason}`,
    `time        ${new Date().toISOString()}`,
    `regenerate  POST /api/books/${bookId}/regenerate-page  { "pageIndex": <n> }   (or "cover")`,
  ];
  console.error(
    `\n${"!".repeat(72)}\n` +
    `!!  BOOK GENERATION FAILED — illustrations missing (law 1.2)\n` +
    lines.map(l => `!!  ${l}`).join("\n") +
    `\n${"!".repeat(72)}\n`
  );
  // Group ד: the local record is written BEFORE the email attempt, so it
  // exists even if Resend (or the network, or the process) dies mid-alert.
  recordFailure("book-generation-failed", { bookId, child: childName || null, missing, reason });
  // new Resend() succeeds without a key, so the key itself is the real guard.
  const ownerEmail = process.env.ADMIN_EMAIL;
  if (!process.env.RESEND_API_KEY || !ownerEmail) return;
  try {
    // Resend resolves with { error } instead of throwing — checked, or this
    // alert mail silently "succeeds" on a 401 (proved live 2026-12-14).
    const { error: sendErr } = await resend.emails.send({
      from: EMAIL_FROM,
      to: ownerEmail,
      subject: `❌ ספר נכשל — חסרים איורים — ${childName || bookId.substring(0, 8)}`,
      text: `הפקת הספר נכשלה. חסרים איורים, ולכן הספר לא נשלח ללקוחה.\n\n${lines.join("\n")}\n`,
    });
    if (sendErr) throw new Error(`Resend rejected the send: ${sendErr.message}`);
  } catch (err) {
    console.error(`alertOwnerBookFailed [${bookId}]: owner email failed: ${err.message}`);
  }
}

// ─── Spend alerts — owner mandate 2026-12-16 ─────────────────────────────────
// "התראה אליי בחציית סף ועצירה קשה מעבר לו". Two levels, each fired once per
// day: "warn" when 80% of either daily limit is crossed, "cap" when the hard
// stop engages. Same shape as alertOwnerBookFailed: the loud log block is the
// guarantee; the email is best-effort and needs RESEND_API_KEY + ADMIN_EMAIL.
async function alertOwnerSpend(level, s) {
  const title = level === "cap"
    ? "DAILY SPEND CAP REACHED — HARD STOP (no further OpenAI calls today)"
    : `SPEND WARNING — ${Math.round(SPEND_WARN_FRACTION * 100)}% of a daily limit crossed`;
  const lines = [
    `day         ${s.day}`,
    `calls       ${s.calls} / ${s.callLimit}`,
    `dollars     $${s.dollars.toFixed(2)} / $${s.dollarCap.toFixed(2)} (measured image spend)`,
    `triggered   by a "${s.kind}" call`,
    `time        ${new Date().toISOString()}`,
    `limits      SPEND_DAILY_CALL_LIMIT / SPEND_DAILY_DOLLAR_CAP (env; reset at local midnight)`,
  ];
  console.error(
    `\n${"!".repeat(72)}\n` +
    `!!  ${title}\n` +
    lines.map(l => `!!  ${l}`).join("\n") +
    `\n${"!".repeat(72)}\n`
  );
  const ownerEmail = process.env.ADMIN_EMAIL;
  if (!process.env.RESEND_API_KEY || !ownerEmail) return;
  try {
    const { error: sendErr } = await resend.emails.send({
      from: EMAIL_FROM,
      to: ownerEmail,
      subject: level === "cap"
        ? `🛑 תקרת ההוצאה היומית נחצתה — המנוע נעצר (${s.day})`
        : `⚠️ התראת הוצאה — נחצו ${Math.round(SPEND_WARN_FRACTION * 100)}% מהמגבלה היומית (${s.day})`,
      text: (level === "cap"
        ? `תקרת ההוצאה היומית נחצתה. כל קריאה נוספת ל-OpenAI נחסמת היום (עצירה קשה).\n\n`
        : `נחצו ${Math.round(SPEND_WARN_FRACTION * 100)}% מאחת המגבלות היומיות. המנוע ממשיך לעבוד; זו התראה בלבד.\n\n`) +
        lines.join("\n") + "\n",
    });
    if (sendErr) throw new Error(`Resend rejected the send: ${sendErr.message}`);
  } catch (err) {
    console.error(`alertOwnerSpend: owner email failed: ${err.message}`);
  }
}

// The gate reads the ledger through the same Supabase client everything else
// uses, and alerts through the function above. One init, at load, before any
// request can arrive.
initSpend(supabase, alertOwnerSpend);

// Owner ruling 2026-12-14 (fix 2d): "מייל שלא נשלח ללקוחה — התראה אליי. לקוחה
// ששילמה חייבת לקבל את הקישור." The book-ready email deliberately never throws
// (an email failure must not fail a finished book), which until now meant the
// failure was one console.error line and nothing else — a paid customer with a
// complete book and no link, and no one told. This alert is called from INSIDE
// sendBookReadyEmail on both of its silent paths (no address recorded; Resend
// send failed), so every call site is covered by one choke point. The log block
// is the guarantee; the owner mail is best-effort — if Resend itself is down it
// will fail for the owner too, and the log block is what remains. The alert
// carries the delivery link so the owner can forward it to the customer by hand.
async function alertOwnerEmailNotDelivered(book, reason) {
  const appUrl = process.env.APP_URL || "https://app.lifebooksil.com";
  const lines = [
    `bookId      ${book.bookId}`,
    `child       ${book.childName || "(unknown)"}`,
    `customer    ${book.customerEmail || "(NO ADDRESS RECORDED)"}`,
    `paid        ${book.purchaseUnlocked ? "yes — the customer is owed this link" : (book.paymentStatus || "unknown")}`,
    `reason      ${reason}`,
    `time        ${new Date().toISOString()}`,
    `the link    ${appUrl}/delivery.html?bookId=${book.bookId}`,
    `resend via  POST /api/books/${book.bookId}/resend-email`,
  ];
  console.error(
    `\n${"!".repeat(72)}\n` +
    `!!  BOOK-READY EMAIL NOT DELIVERED — the book is ready, the customer has no link\n` +
    lines.map(l => `!!  ${l}`).join("\n") +
    `\n${"!".repeat(72)}\n`
  );
  // Group ד: a paid customer without her link is the one failure that must
  // survive EVERYTHING — the log scrolling away, Resend being down, the DB
  // being down. The local record is written before the email is even tried.
  recordFailure("book-ready-email-not-delivered", {
    bookId:   book.bookId,
    child:    book.childName || null,
    customer: book.customerEmail || null,
    paid:     book.purchaseUnlocked === true,
    reason,
    link:     `${appUrl}/delivery.html?bookId=${book.bookId}`,
  });
  const ownerEmail = process.env.ADMIN_EMAIL;
  if (!process.env.RESEND_API_KEY || !ownerEmail) return;
  try {
    // Same Resend { error } check as everywhere in this chain — without it the
    // owner mail "succeeds" on a 401 and the alert claim is hollow.
    const { error: sendErr } = await resend.emails.send({
      from: EMAIL_FROM,
      to: ownerEmail,
      subject: `⚠️ מייל "הספר מוכן" לא נשלח ללקוחה — ${book.childName || book.bookId.substring(0, 8)}`,
      text: `הספר מוכן אבל הלקוחה לא קיבלה את הקישור. אפשר להעביר לה אותו ידנית.\n\n${lines.join("\n")}\n`,
    });
    if (sendErr) throw new Error(`Resend rejected the send: ${sendErr.message}`);
  } catch (err) {
    console.error(`alertOwnerEmailNotDelivered [${book.bookId}]: owner email failed too: ${err.message} — the log block above is the record`);
  }
}

// ─── print_orders DB helpers ────────────────────────────────────────────────
// One row per paid printed/bundle order. Dedup key = shopify_order_id (UNIQUE).
// Status lifecycle: awaiting_admin_approval → sent_to_bookpod (via admin page).
function printOrderRowToObj(row) {
  if (!row) return null;
  return {
    id:              row.id,
    bookId:          row.book_id,
    shopifyOrderId:  row.shopify_order_id,
    format:          row.format,                 // "printed" | "bundle"
    status:          row.status,                 // "awaiting_admin_approval" | "sent_to_bookpod"
    shipping:        row.shipping || {},         // jsonb: name/phone/email/address/city/zip/country
    contentPdfUrl:   row.content_pdf_url || null,
    coverPdfUrl:     row.cover_pdf_url  || null,
    bookpodBookId:   row.bookpod_book_id || null,
    bookpodOrderId:  row.bookpod_order_id || null,
    createdAt:       row.created_at || null,
    updatedAt:       row.updated_at || null,
  };
}

// Look up an existing print order by Shopify order id (dedup guard).
async function getPrintOrderByShopifyId(shopifyOrderId) {
  const { data, error } = await supabase
    .from("print_orders")
    .select("*")
    .eq("shopify_order_id", String(shopifyOrderId))
    .maybeSingle();
  if (error) throw error;
  return printOrderRowToObj(data);
}

// Insert a new print order. Relies on a UNIQUE(shopify_order_id) constraint as
// the hard dedup net: a duplicate webhook throws (Postgres 23505) and we swallow it.
// Returns the created row, or null if it already existed.
async function insertPrintOrder(rec) {
  const { data, error } = await supabase
    .from("print_orders")
    .insert({
      book_id:          rec.bookId,
      shopify_order_id: String(rec.shopifyOrderId),
      format:           rec.format,
      status:           "awaiting_admin_approval",
      shipping:         rec.shipping || {},
      content_pdf_url:  rec.contentPdfUrl || null,
      cover_pdf_url:    rec.coverPdfUrl  || null,
    })
    .select()
    .maybeSingle();
  if (error) {
    if (error.code === "23505") {   // unique_violation — duplicate webhook
      console.log(`[print_orders] duplicate shopify_order_id=${rec.shopifyOrderId} — skipping insert`);
      return null;
    }
    throw error;
  }
  return printOrderRowToObj(data);
}

async function updatePrintOrder(id, patch) {
  const dbPatch = { updated_at: new Date().toISOString() };
  if ("status"         in patch) dbPatch.status           = patch.status;
  if ("contentPdfUrl"  in patch) dbPatch.content_pdf_url  = patch.contentPdfUrl;
  if ("coverPdfUrl"    in patch) dbPatch.cover_pdf_url    = patch.coverPdfUrl;
  if ("bookpodBookId"  in patch) dbPatch.bookpod_book_id  = patch.bookpodBookId;
  if ("bookpodOrderId" in patch) dbPatch.bookpod_order_id = patch.bookpodOrderId;
  const { error } = await supabase
    .from("print_orders")
    .update(dbPatch)
    .eq("id", id);
  if (error) throw error;
}

async function listPendingPrintOrders() {
  const { data, error } = await supabase
    .from("print_orders")
    .select("*")
    .eq("status", "awaiting_admin_approval")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data || []).map(printOrderRowToObj);
}

// Most recent print order for a book, or null. Used to answer "what did this
// customer actually buy?" on the delivery page. The webhook detects the format
// but never writes it to the book row, so print_orders is the only record of
// it — and it is enough: a row exists only for printed and bundle orders, and
// it carries the format itself.
async function getLatestPrintOrderByBookId(bookId) {
  const { data, error } = await supabase
    .from("print_orders")
    .select("*")
    .eq("book_id", bookId)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  return printOrderRowToObj((data || [])[0]);
}

async function getPrintOrderById(id) {
  const { data, error } = await supabase
    .from("print_orders")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return printOrderRowToObj(data);
}

// Map the shipping shape we store on the print order ({name, phone, email,
// address, city, zip, country}) to the shape bookpod.createOrder expects
// ({firstName, lastName, email, phone, address, city, postalCode, country}).
function printShippingToBookpod(shipping) {
  const parts = String(shipping?.name || "").trim().split(/\s+/).filter(Boolean);
  const firstName = parts.shift() || "";
  const lastName  = parts.join(" ");
  return {
    firstName,
    lastName,
    email:      shipping?.email   || "",
    phone:      shipping?.phone   || "",
    address:    shipping?.address || "",
    city:       shipping?.city    || "",
    postalCode: shipping?.zip     || "",
    country:    shipping?.country || "IL",
  };
}

// The name the book carries in the Bookpod account. `title` is the only naming
// field their API has — there is no separate internal/hidden id — so this string
// is the ONLY way to tell one customer's book from another in their dashboard.
// Shape: "<story title> · <family name> · <first 8 of our bookId>". The story
// title already contains the child's first name, so we never repeat it; the
// family name disambiguates two children called the same thing, and the id
// prefix ties the row back to a card in the print station. Parts that are
// missing are dropped rather than left as empty separators.
function buildBookpodTitle(book, bookId, lastName) {
  const storyTitle = String(book?.generatedBook?.title || "").trim();
  const childName  = String(book?.childName || "").trim();
  const head = storyTitle || (childName ? `הספר של ${childName}` : "Lifebook");
  return [head, String(lastName || "").trim(), String(bookId).slice(0, 8)]
    .filter(Boolean)
    .join(" · ");
}

// ─── Routes ───────────────────────────────────────────────────────────────────
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// ─── Public storefront config ─────────────────────────────────────────────────
// Exposes the Shopify store URL + the format variant IDs to the checkout page.
// Variant IDs are NOT secret — they already appear in the public cart permalink.
// Two products only (owner ruling 2026-12-15): digital 79, printed 119 which
// includes the digital version as a gift. The 149 bundle was removed; its env
// var is still READ below only so a legacy bundle order replaying through the
// webhook is recognised and honoured.
const SHOPIFY_STORE_URL = process.env.SHOPIFY_STORE_URL || "https://lifebooksil.com";
const SHOPIFY_VARIANT_DIGITAL = process.env.SHOPIFY_VARIANT_DIGITAL || "51011956375798";
const SHOPIFY_VARIANT_PRINTED = process.env.SHOPIFY_VARIANT_PRINTED || "";
const SHOPIFY_VARIANT_BUNDLE  = process.env.SHOPIFY_VARIANT_BUNDLE  || ""; // legacy orders only
app.get("/api/public-config", (req, res) => {
  res.json({
    shopifyStore: SHOPIFY_STORE_URL,
    variants: {
      digital: SHOPIFY_VARIANT_DIGITAL,
      printed: SHOPIFY_VARIANT_PRINTED,
    },
    prices: { digital: 79, printed: 119 },
  });
});

// ─── OpenAI health check ──────────────────────────────────────────────────────
app.get("/api/test-openai", async (req, res) => {
  try {
    const keySnippet = process.env.OPENAI_API_KEY
      ? `${process.env.OPENAI_API_KEY.substring(0, 8)}...`
      : "NOT SET";
    console.log(`[test-openai] key=${keySnippet}`);
    // WRITER_MODEL, not a hardcoded model name. A health check is only useful if
    // it exercises the model the engine actually calls; this one named gpt-4o-mini,
    // which is retired on 2026-01-14 and no longer used anywhere in the pipeline,
    // so it would have started failing while the engine was perfectly healthy.
    // Spend gate + ledger like every other OpenAI call — the health check is
    // also the cheapest live proof that the gate-then-record path works
    // end-to-end (tools/spend-proof.mjs phase 3 uses it for exactly that).
    await assertSpendAllowed("health");
    let completion;
    try {
      completion = await openai.chat.completions.create({
        model: WRITER_MODEL,
        messages: [{ role: "user", content: "Say hello in one word." }],
        max_tokens: 10
      });
    } finally {
      await recordSpend("health");
    }
    const reply = completion.choices?.[0]?.message?.content || "(no reply)";
    console.log(`[test-openai] success — reply: ${reply}`);
    return res.json({ status: "ok", reply, keySnippet });
  } catch (err) {
    console.error(`[test-openai] FAILED: ${err.message}`);
    return res.status(500).json({ status: "error", message: err.message });
  }
});

// Main book fetch — returns full book including image URLs from Supabase Storage.
// Used by delivery.html, reader.html, preview.html, success.html polling, etc.
// Image columns now contain Storage URLs (small strings), not base64 — safe to fetch.
app.get("/api/books/:bookId", async (req, res) => {
  try {
    const book = await getBook(req.params.bookId);
    if (!book) return res.status(404).json({ status: "error", message: "Book not found" });

    // ── Pre-payment read protection — owner mandate 2026-12-16 (group ד) ────
    // This endpoint used to hand the ENTIRE book to anyone holding the bookId:
    // the parent's email address, all 12 pages of story text, all 12
    // illustration URLs — before a shekel was paid. The product sells a book
    // whose preview is the cover + the first two pages; the API must sell the
    // same thing. "Paid" here matches reader.html's own gate: purchaseUnlocked
    // OR paymentStatus === "paid" (a printed-format order is paid too).
    //
    // The shaping preserves every SHAPE the unpaid pages rely on — pages keeps
    // its full length (step tracker counts it), fullImages keeps its full
    // length (readiness counts filter(Boolean)) — only the CONTENT beyond the
    // preview window is blanked. Title and subtitle stay: they are the
    // preview's sales pitch. The parent's email is simply never anyone's
    // business on a public endpoint — it is stripped whenever unpaid.
    const paid = book.purchaseUnlocked === true || book.paymentStatus === "paid";
    if (!paid) {
      const PREVIEW_PAGES = 2;
      book.customerEmail = "";
      if (book.generatedBook && Array.isArray(book.generatedBook.pages)) {
        book.generatedBook = {
          title:    book.generatedBook.title    || "",
          subtitle: book.generatedBook.subtitle || "",
          pages:    book.generatedBook.pages.map((p, i) =>
            i < PREVIEW_PAGES ? { text: p?.text || "" } : {}),
        };
      }
      if (Array.isArray(book.fullImages)) {
        book.fullImages = book.fullImages.map((img, i) => (i < PREVIEW_PAGES ? img : null));
      }
    }
    return res.json({ status: "ok", book });
  } catch (err) {
    return res.status(500).json({ status: "error", message: err?.message || "Failed to fetch book" });
  }
});

// ─── Email: Payment confirmation (sent immediately after payment) ─────────────
async function sendPaymentConfirmationEmail(book) {
  if (!book.customerEmail) return;

  const appUrl    = process.env.APP_URL || "https://app.lifebooksil.com";
  const childName = book.childName || "your child";
  const bookTitle = book.generatedBook?.title || `${childName}'s Magical Adventure`;
  const lang      = book.language || "he";

  try {
    // Resend resolves with { error } instead of throwing (proved live
    // 2026-12-14) — without this check the catch below is dead code and the
    // success log lies.
    const { error: sendErr } = await resend.emails.send({
      from:    EMAIL_FROM,
      to:      book.customerEmail,
      subject: lang === "en"
        ? `✅ Payment received — ${childName}'s book is on its way!`
        : `✅ קיבלנו את התשלום שלך — הספר של ${childName} בדרך!`,
      html: lang === "en" ? `
<!DOCTYPE html>
<html dir="ltr">
<head><meta charset="UTF-8"/></head>
<body style="margin:0;padding:0;background:#fdf6ec;font-family:Assistant,Arial,sans-serif;direction:ltr;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#fdf6ec;padding:40px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:24px;overflow:hidden;box-shadow:0 8px 40px rgba(100,60,20,0.12);border:1px solid #ede0c8;">
        <tr>
          <td style="background:linear-gradient(135deg,#1a1008,#5c3d1e);padding:36px;text-align:center;">
            <img src="https://lifebooksil.com/assets/branding/lifebook-logo.webp" alt="Lifebook" style="height:54px;width:auto;display:block;margin:0 auto 10px;" />
            <div style="font-size:11px;color:#c4a87a;margin-top:5px;letter-spacing:2px;text-transform:uppercase;">Personalized Children's Books</div>
          </td>
        </tr>
        <tr>
          <td style="padding:36px 40px;direction:ltr;text-align:left;">
            <p style="font-family:Assistant,Arial,sans-serif;font-size:26px;color:#3a2810;margin:0 0 12px;line-height:1.2;font-weight:700;">Payment received! ✅</p>
            <p style="font-size:15px;color:#7a6048;line-height:1.7;margin:0 0 24px;">
              Payment confirmed — <strong>${childName}</strong>'s personalized book is now being created.
              Our AI is writing the story and illustrating every page — usually takes <strong>5–10 minutes</strong>.
            </p>
            <table cellpadding="0" cellspacing="0" width="100%" style="background:#fdf6ec;border-radius:14px;border:1px solid #ede0c8;margin-bottom:24px;">
              <tr>
                <td style="padding:18px 22px;direction:ltr;text-align:left;">
                  <p style="font-family:Assistant,Arial,sans-serif;font-size:17px;color:#5c3d1e;margin:0 0 6px;">"${bookTitle}"</p>
                  <p style="font-size:13px;color:#8a6240;margin:0 0 14px;">A personalized story for ${childName}</p>
                  <table cellpadding="0" cellspacing="0">
                    <tr>
                      <td style="padding-right:28px;">
                        <span style="font-size:10px;color:#c8922a;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;">Status</span><br/>
                        <span style="font-size:14px;color:#3a2810;">Creating illustrations...</span>
                      </td>
                      <td>
                        <span style="font-size:10px;color:#c8922a;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;">Est. time</span><br/>
                        <span style="font-size:14px;color:#3a2810;">5–10 minutes</span>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
            <p style="font-size:14px;color:#7a6048;line-height:1.7;margin:0;">
              You'll receive another email as soon as your book is ready to read and download.
              No need to keep the page open — we'll come to you! 📬
            </p>
            <hr style="border:none;border-top:1px solid #f0e4d0;margin:24px 0 18px;" />
            <p style="font-size:12px;color:#b09070;line-height:1.6;margin:0;">
              Questions? Just reply to this email and we'll be happy to help.<br/>
              Thank you for creating with Lifebook 💛
            </p>
          </td>
        </tr>
        <tr>
          <td style="background:#fdf6ec;border-top:1px solid #ede0c8;padding:16px 40px;text-align:center;">
            <p style="font-size:11px;color:#c4a87a;margin:0;">
              © 2026 Lifebook · <a href="${appUrl}/contact.html" style="color:#c8922a;text-decoration:none;">Contact Us</a>
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
      `.trim() : `
<!DOCTYPE html>
<html dir="rtl">
<head><meta charset="UTF-8"/></head>
<body style="margin:0;padding:0;background:#fdf6ec;font-family:Assistant,Arial,sans-serif;direction:rtl;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#fdf6ec;padding:40px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:24px;overflow:hidden;box-shadow:0 8px 40px rgba(100,60,20,0.12);border:1px solid #ede0c8;">

        <!-- Header -->
        <tr>
          <td style="background:linear-gradient(135deg,#1a1008,#5c3d1e);padding:36px;text-align:center;">
            <img src="https://lifebooksil.com/assets/branding/lifebook-logo.webp" alt="Lifebook" style="height:54px;width:auto;display:block;margin:0 auto 10px;" />
            <div style="font-size:11px;color:#c4a87a;margin-top:5px;letter-spacing:2px;text-transform:uppercase;">ספרי ילדים מותאמים אישית</div>
          </td>
        </tr>

        <!-- Body -->
        <tr>
          <td style="padding:36px 40px;direction:rtl;text-align:right;">
            <p style="font-family:Assistant,Arial,sans-serif;font-size:26px;color:#3a2810;margin:0 0 12px;line-height:1.2;font-weight:700;">
              קיבלנו את התשלום! ✅
            </p>
            <p style="font-size:15px;color:#7a6048;line-height:1.7;margin:0 0 24px;">
              התשלום התקבל בהצלחה והספר המותאם אישית של <strong>${childName}</strong> נמצא כעת בייצור.
              הבינה המלאכותית שלנו כותבת את הסיפור ומאיירת כל עמוד — בדרך כלל לוקח <strong>5–10 דקות</strong>.
            </p>

            <!-- Status box -->
            <table cellpadding="0" cellspacing="0" width="100%" style="background:#fdf6ec;border-radius:14px;border:1px solid #ede0c8;margin-bottom:24px;">
              <tr>
                <td style="padding:18px 22px;direction:rtl;text-align:right;">
                  <p style="font-family:Assistant,Arial,sans-serif;font-size:17px;color:#5c3d1e;margin:0 0 6px;">"${bookTitle}"</p>
                  <p style="font-size:13px;color:#8a6240;margin:0 0 14px;">סיפור מותאם אישית עבור ${childName}</p>
                  <table cellpadding="0" cellspacing="0">
                    <tr>
                      <td style="padding-left:28px;">
                        <span style="font-size:10px;color:#c8922a;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;">סטטוס</span><br/>
                        <span style="font-size:14px;color:#3a2810;">יוצר איורים...</span>
                      </td>
                      <td>
                        <span style="font-size:10px;color:#c8922a;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;">זמן משוער</span><br/>
                        <span style="font-size:14px;color:#3a2810;">5–10 דקות</span>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>

            <p style="font-size:14px;color:#7a6048;line-height:1.7;margin:0;">
              תקבלו מייל נוסף ברגע שהספר מוכן לקריאה והורדה.
              אין צורך להשאיר את הדף פתוח — נגיע אליכם! 📬
            </p>

            <hr style="border:none;border-top:1px solid #f0e4d0;margin:24px 0 18px;" />

            <p style="font-size:12px;color:#b09070;line-height:1.6;margin:0;">
              יש שאלות? פשוט ענו למייל הזה ונשמח לעזור.<br/>
              תודה שיצרתם עם Lifebook 💛
            </p>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="background:#fdf6ec;border-top:1px solid #ede0c8;padding:16px 40px;text-align:center;">
            <p style="font-size:11px;color:#c4a87a;margin:0;">
              © 2026 Lifebook · <a href="${appUrl}/contact.html" style="color:#c8922a;text-decoration:none;">צור קשר</a>
            </p>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>
      `.trim()
    });
    if (sendErr) throw new Error(`Resend rejected the send: ${sendErr.message} (${sendErr.name || sendErr.statusCode || "no code"})`);
    console.log("Payment confirmation email sent to:", book.customerEmail);
  } catch(err) {
    console.error("Failed to send payment confirmation email:", err.message);
  }
}

// ─── Email: Printed-order confirmation ────────────────────────────────────────
// CURRENTLY UNCALLED (owner ruling 2026-12-15): printed now includes the
// digital book, so printed orders go through the digital unlock + two-email
// path like every format. Kept for the future "הספר בדרך" shipping email —
// see the Future Cards section in CLAUDE.md.
// Warm + reassuring: the customer paid and will wait ~a week with nothing in hand.
// Tell them exactly what happens next, an estimated timeline, and that shipping
// updates arrive by email from our print partner.
async function sendPrintOrderConfirmationEmail(book) {
  if (!book.customerEmail) return;

  // app., not the apex: the apex resolves to Shopify and does not serve
  // contact.html, which is the only page this appUrl links to. The default is
  // reached only when APP_URL is unset, and even then the link must open.
  const appUrl    = process.env.APP_URL || "https://app.lifebooksil.com";
  const childName = book.childName || "your child";
  const bookTitle = book.generatedBook?.title || `${childName}'s Magical Adventure`;
  const lang      = book.language || "he";

  try {
    // Resend resolves with { error } instead of throwing (proved live
    // 2026-12-14) — without this check the catch below is dead code.
    const { error: sendErr } = await resend.emails.send({
      from:    EMAIL_FROM,
      to:      book.customerEmail,
      subject: lang === "en"
        ? `✅ Thank you! ${childName}'s printed book is on its way`
        : `✅ תודה! הספר המודפס של ${childName} בדרך אליכם`,
      html: lang === "en" ? `
<!DOCTYPE html>
<html dir="ltr">
<head><meta charset="UTF-8"/></head>
<body style="margin:0;padding:0;background:#fdf6ec;font-family:Assistant,Arial,sans-serif;direction:ltr;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#fdf6ec;padding:40px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:24px;overflow:hidden;box-shadow:0 8px 40px rgba(100,60,20,0.12);border:1px solid #ede0c8;">
        <tr>
          <td style="background:linear-gradient(135deg,#1a1008,#5c3d1e);padding:36px;text-align:center;">
            <img src="https://lifebooksil.com/assets/branding/lifebook-logo.webp" alt="Lifebook" style="height:54px;width:auto;display:block;margin:0 auto 10px;" />
            <div style="font-size:11px;color:#c4a87a;margin-top:5px;letter-spacing:2px;text-transform:uppercase;">Personalized Children's Books</div>
          </td>
        </tr>
        <tr>
          <td style="padding:36px 40px;direction:ltr;text-align:left;">
            <p style="font-family:Assistant,Arial,sans-serif;font-size:26px;color:#3a2810;margin:0 0 12px;line-height:1.2;font-weight:700;">Thank you! Your order is confirmed ✅</p>
            <p style="font-size:15px;color:#7a6048;line-height:1.7;margin:0 0 24px;">
              <strong>${childName}</strong>'s printed book — <em>"${bookTitle}"</em> — is now heading to our print partner.
              Here's exactly what happens next:
            </p>
            <table cellpadding="0" cellspacing="0" width="100%" style="background:#fdf6ec;border-radius:14px;border:1px solid #ede0c8;margin-bottom:24px;">
              <tr><td style="padding:20px 22px;direction:ltr;text-align:left;">
                <p style="font-size:14px;color:#3a2810;line-height:1.9;margin:0;">
                  <strong style="color:#c8922a;">1.</strong> We prepare your book files and send them to print.<br/>
                  <strong style="color:#c8922a;">2.</strong> Your softcover book is professionally printed and bound.<br/>
                  <strong style="color:#c8922a;">3.</strong> It ships to the address you provided.
                </p>
              </td></tr>
            </table>
            <p style="font-size:14px;color:#7a6048;line-height:1.7;margin:0 0 8px;">
              We'll email you the moment your book goes to print — there's nothing you need to do right now. 📦
            </p>
            <hr style="border:none;border-top:1px solid #f0e4d0;margin:24px 0 18px;" />
            <p style="font-size:12px;color:#b09070;line-height:1.6;margin:0;">
              Questions? Just reply to this email and we'll be happy to help.<br/>
              Thank you for creating with Lifebook 💛
            </p>
          </td>
        </tr>
        <tr>
          <td style="background:#fdf6ec;border-top:1px solid #ede0c8;padding:16px 40px;text-align:center;">
            <p style="font-size:11px;color:#c4a87a;margin:0;">© 2026 Lifebook · <a href="${appUrl}/contact.html" style="color:#c8922a;text-decoration:none;">Contact Us</a></p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
      `.trim() : `
<!DOCTYPE html>
<html dir="rtl">
<head><meta charset="UTF-8"/></head>
<body style="margin:0;padding:0;background:#fdf6ec;font-family:Assistant,Arial,sans-serif;direction:rtl;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#fdf6ec;padding:40px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:24px;overflow:hidden;box-shadow:0 8px 40px rgba(100,60,20,0.12);border:1px solid #ede0c8;">
        <tr>
          <td style="background:linear-gradient(135deg,#1a1008,#5c3d1e);padding:36px;text-align:center;">
            <img src="https://lifebooksil.com/assets/branding/lifebook-logo.webp" alt="Lifebook" style="height:54px;width:auto;display:block;margin:0 auto 10px;" />
            <div style="font-size:11px;color:#c4a87a;margin-top:5px;letter-spacing:2px;text-transform:uppercase;">ספרי ילדים מותאמים אישית</div>
          </td>
        </tr>
        <tr>
          <td style="padding:36px 40px;direction:rtl;text-align:right;">
            <p style="font-family:Assistant,Arial,sans-serif;font-size:26px;color:#3a2810;margin:0 0 12px;line-height:1.2;font-weight:700;">תודה! ההזמנה שלכם התקבלה ✅</p>
            <p style="font-size:15px;color:#7a6048;line-height:1.7;margin:0 0 24px;">
              הספר המודפס של <strong>${childName}</strong> — <em>"${bookTitle}"</em> — יוצא עכשיו לדרך אל בית הדפוס שלנו.
              הנה בדיוק מה שקורה מכאן:
            </p>
            <table cellpadding="0" cellspacing="0" width="100%" style="background:#fdf6ec;border-radius:14px;border:1px solid #ede0c8;margin-bottom:24px;">
              <tr><td style="padding:20px 22px;direction:rtl;text-align:right;">
                <p style="font-size:14px;color:#3a2810;line-height:1.9;margin:0;">
                  <strong style="color:#c8922a;">1.</strong> אנחנו מכינים את קובצי הספר ושולחים אותם לדפוס.<br/>
                  <strong style="color:#c8922a;">2.</strong> הספר בכריכה רכה מודפס ונכרך באיכות מקצועית.<br/>
                  <strong style="color:#c8922a;">3.</strong> הוא נשלח לכתובת שמסרתם.
                </p>
              </td></tr>
            </table>
            <p style="font-size:14px;color:#7a6048;line-height:1.7;margin:0 0 8px;">
              נעדכן אתכם במייל ברגע שהספר יוצא להדפסה — אין שום דבר שצריך לעשות כרגע. 📦
            </p>
            <hr style="border:none;border-top:1px solid #f0e4d0;margin:24px 0 18px;" />
            <p style="font-size:12px;color:#b09070;line-height:1.6;margin:0;">
              יש שאלות? פשוט ענו למייל הזה ונשמח לעזור.<br/>
              תודה שיצרתם עם Lifebook 💛
            </p>
          </td>
        </tr>
        <tr>
          <td style="background:#fdf6ec;border-top:1px solid #ede0c8;padding:16px 40px;text-align:center;">
            <p style="font-size:11px;color:#c4a87a;margin:0;">© 2026 Lifebook · <a href="${appUrl}/contact.html" style="color:#c8922a;text-decoration:none;">צור קשר</a></p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
      `.trim()
    });
    if (sendErr) throw new Error(`Resend rejected the send: ${sendErr.message} (${sendErr.name || sendErr.statusCode || "no code"})`);
    console.log("Printed-order confirmation email sent to:", book.customerEmail);
  } catch(err) {
    console.error("Failed to send printed-order confirmation email:", err.message);
  }
}

// ─── Email: Printed book sent to press ───────────────────────────────────────
// Closes the silence between "we took your money" and "a parcel arrived". Sent
// from the approval station the moment createOrder succeeds — never before, so
// it can only ever describe something that really happened.
//
// It deliberately gives NO delivery estimate. Bookpod told us in writing
// (2026-09-06) that printing takes 1-2 working days and shipping 3-5, but
// explicitly without committing to it — so those are numbers to plan against,
// not numbers to promise a customer. Revisit only if they ever commit.
//
// Their own WordPress plugin uses no tracking at all: it stores a local 'sent'
// flag and never updates it. In the same message, though, they say a tracking
// API exists and that an automatic email is sent. Neither is wired up here yet
// — see LIFEBOOK_SPEC.md §5 and the "הספר בדרך" card.
async function sendPrintSentToPressEmail(book, orderRefs = {}) {
  if (!book.customerEmail) return;

  const appUrl    = process.env.APP_URL || "https://app.lifebooksil.com";
  const childName = book.childName || "your child";
  const bookTitle = book.generatedBook?.title || `${childName}'s Magical Adventure`;
  const lang      = book.language || "he";

  const pressNo   = orderRefs.bookpodOrderId  ? String(orderRefs.bookpodOrderId)  : "";
  const shopNo    = orderRefs.shopifyOrderId  ? String(orderRefs.shopifyOrderId)  : "";

  const refsHe = [
    shopNo  ? `<strong>מספר ההזמנה שלכם:</strong> ${shopNo}` : "",
    pressNo ? `<strong>מספר ההזמנה בבית הדפוס:</strong> ${pressNo}` : "",
  ].filter(Boolean).join("<br/>");
  const refsEn = [
    shopNo  ? `<strong>Your order number:</strong> ${shopNo}` : "",
    pressNo ? `<strong>Print-house order number:</strong> ${pressNo}` : "",
  ].filter(Boolean).join("<br/>");

  try {
    // Resend resolves with { error } instead of throwing (proved live
    // 2026-12-14) — without this check the catch below is dead code.
    const { error: sendErr } = await resend.emails.send({
      from:    EMAIL_FROM,
      to:      book.customerEmail,
      subject: lang === "en"
        ? `🖨️ ${childName}'s book has gone to print`
        : `🖨️ הספר של ${childName} יצא להדפסה`,
      html: lang === "en" ? `
<!DOCTYPE html>
<html dir="ltr">
<head><meta charset="UTF-8"/></head>
<body style="margin:0;padding:0;background:#fdf6ec;font-family:Assistant,Arial,sans-serif;direction:ltr;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#fdf6ec;padding:40px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:24px;overflow:hidden;box-shadow:0 8px 40px rgba(100,60,20,0.12);border:1px solid #ede0c8;">
        <tr>
          <td style="background:linear-gradient(135deg,#1a1008,#5c3d1e);padding:36px;text-align:center;">
            <img src="https://lifebooksil.com/assets/branding/lifebook-logo.webp" alt="Lifebook" style="height:54px;width:auto;display:block;margin:0 auto 10px;" />
            <div style="font-size:11px;color:#c4a87a;margin-top:5px;letter-spacing:2px;text-transform:uppercase;">Personalized Children's Books</div>
          </td>
        </tr>
        <tr>
          <td style="padding:36px 40px;direction:ltr;text-align:left;">
            <p style="font-family:Assistant,Arial,sans-serif;font-size:26px;color:#3a2810;margin:0 0 12px;line-height:1.2;font-weight:700;">Your book has gone to print 🖨️</p>
            <p style="font-size:15px;color:#7a6048;line-height:1.7;margin:0 0 24px;">
              We went through <strong>${childName}</strong>'s book — <em>"${bookTitle}"</em> — page by page, approved it,
              and it is now with our print house.
            </p>
            <table cellpadding="0" cellspacing="0" width="100%" style="background:#fdf6ec;border-radius:14px;border:1px solid #ede0c8;margin-bottom:24px;">
              <tr><td style="padding:20px 22px;direction:ltr;text-align:left;">
                <p style="font-size:14px;color:#3a2810;line-height:1.9;margin:0;">
                  <strong style="color:#c8922a;">1.</strong> The book is printed as a softcover on quality paper.<br/>
                  <strong style="color:#c8922a;">2.</strong> It is packed and shipped to the address you provided.<br/>
                  <strong style="color:#c8922a;">3.</strong> From here there is nothing left to do — your parcel is on its way.
                </p>
              </td></tr>
            </table>
            ${refsEn ? `<p style="font-size:14px;color:#7a6048;line-height:1.8;margin:0 0 8px;">
              ${refsEn}<br/>
              <span style="color:#b09070;">Keep these in case you need to contact us about your delivery.</span>
            </p>` : ""}
            <p style="font-size:14px;color:#7a6048;line-height:1.7;margin:0;">
              We'll email you again as soon as the parcel leaves. 📦
            </p>
            <hr style="border:none;border-top:1px solid #f0e4d0;margin:24px 0 18px;" />
            <p style="font-size:12px;color:#b09070;line-height:1.6;margin:0;">
              Questions? Just reply to this email and we'll be happy to help.<br/>
              Thank you for creating with Lifebook 💛
            </p>
          </td>
        </tr>
        <tr>
          <td style="background:#fdf6ec;border-top:1px solid #ede0c8;padding:16px 40px;text-align:center;">
            <p style="font-size:11px;color:#c4a87a;margin:0;">© 2026 Lifebook · <a href="${appUrl}/contact.html" style="color:#c8922a;text-decoration:none;">Contact Us</a></p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
      `.trim() : `
<!DOCTYPE html>
<html dir="rtl">
<head><meta charset="UTF-8"/></head>
<body style="margin:0;padding:0;background:#fdf6ec;font-family:Assistant,Arial,sans-serif;direction:rtl;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#fdf6ec;padding:40px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:24px;overflow:hidden;box-shadow:0 8px 40px rgba(100,60,20,0.12);border:1px solid #ede0c8;">
        <tr>
          <td style="background:linear-gradient(135deg,#1a1008,#5c3d1e);padding:36px;text-align:center;">
            <img src="https://lifebooksil.com/assets/branding/lifebook-logo.webp" alt="Lifebook" style="height:54px;width:auto;display:block;margin:0 auto 10px;" />
            <div style="font-size:11px;color:#c4a87a;margin-top:5px;letter-spacing:2px;text-transform:uppercase;">ספרי ילדים מותאמים אישית</div>
          </td>
        </tr>
        <tr>
          <td style="padding:36px 40px;direction:rtl;text-align:right;">
            <p style="font-family:Assistant,Arial,sans-serif;font-size:26px;color:#3a2810;margin:0 0 12px;line-height:1.2;font-weight:700;">הספר יצא להדפסה 🖨️</p>
            <p style="font-size:15px;color:#7a6048;line-height:1.7;margin:0 0 24px;">
              עברנו על הספר של <strong>${childName}</strong> — <em>"${bookTitle}"</em> — עמוד אחר עמוד, אישרנו אותו,
              והוא נמצא עכשיו אצל בית הדפוס שלנו.
            </p>
            <table cellpadding="0" cellspacing="0" width="100%" style="background:#fdf6ec;border-radius:14px;border:1px solid #ede0c8;margin-bottom:24px;">
              <tr><td style="padding:20px 22px;direction:rtl;text-align:right;">
                <p style="font-size:14px;color:#3a2810;line-height:1.9;margin:0;">
                  <strong style="color:#c8922a;">1.</strong> הספר מודפס בכריכה רכה על נייר איכותי.<br/>
                  <strong style="color:#c8922a;">2.</strong> הוא נארז ונשלח לכתובת שמסרתם.<br/>
                  <strong style="color:#c8922a;">3.</strong> מרגע זה אין שום דבר שצריך לעשות — החבילה בדרך.
                </p>
              </td></tr>
            </table>
            ${refsHe ? `<p style="font-size:14px;color:#7a6048;line-height:1.8;margin:0 0 8px;">
              ${refsHe}<br/>
              <span style="color:#b09070;">שמרו אותם למקרה שתרצו לפנות אלינו בנוגע למשלוח.</span>
            </p>` : ""}
            <p style="font-size:14px;color:#7a6048;line-height:1.7;margin:0;">
              נעדכן אתכם במייל ברגע שהחבילה יוצאת. 📦
            </p>
            <hr style="border:none;border-top:1px solid #f0e4d0;margin:24px 0 18px;" />
            <p style="font-size:12px;color:#b09070;line-height:1.6;margin:0;">
              יש שאלות? פשוט ענו למייל הזה ונשמח לעזור.<br/>
              תודה שיצרתם עם Lifebook 💛
            </p>
          </td>
        </tr>
        <tr>
          <td style="background:#fdf6ec;border-top:1px solid #ede0c8;padding:16px 40px;text-align:center;">
            <p style="font-size:11px;color:#c4a87a;margin:0;">© 2026 Lifebook · <a href="${appUrl}/contact.html" style="color:#c8922a;text-decoration:none;">צור קשר</a></p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
      `.trim()
    });
    if (sendErr) throw new Error(`Resend rejected the send: ${sendErr.message} (${sendErr.name || sendErr.statusCode || "no code"})`);
    console.log("Sent-to-press email sent to:", book.customerEmail);
  } catch(err) {
    console.error("Failed to send sent-to-press email:", err.message);
  }
}

// ─── Email: Book ready (sent only after ALL images are generated) ─────────────
async function sendBookReadyEmail(book) {
  if (!book.customerEmail) {
    // Silent path 1 (fix 2d): a paid book with no recorded address used to
    // return with no trace at all. The owner is the only one who can bridge it.
    await alertOwnerEmailNotDelivered(book, "no customer email recorded on the book — nothing was sent");
    return;
  }

  const appUrl    = process.env.APP_URL || "https://app.lifebooksil.com";
  const bookTitle = book.generatedBook?.title    || "Your Magical Storybook";
  const bookSub   = book.generatedBook?.subtitle || "A personalized adventure";
  const childName = book.childName || "your child";
  const pageCount = book.generatedBook?.pages?.length || 12;
  const downloadUrl = `${appUrl}/delivery.html?bookId=${book.bookId}`;
  const lang = book.language || "he";

  try {
    // The Resend SDK does NOT throw on an API error — it resolves with
    // { data, error }. Proved live 2026-12-14: with a broken key this function
    // logged "Book ready email sent" while Resend returned
    // {"error":{"statusCode":401}}. So the returned error must be checked, or
    // the alert below can never fire for an API-level failure.
    const { error: sendErr } = await resend.emails.send({
      from: EMAIL_FROM,
      to:   book.customerEmail,
      subject: lang === "en"
        ? `✨ ${childName}'s book is ready! "${bookTitle}"`
        : `✨ הספר של ${childName} מוכן! "${bookTitle}"`,
      html: lang === "en" ? `
<!DOCTYPE html>
<html dir="ltr">
<head><meta charset="UTF-8"/></head>
<body style="margin:0;padding:0;background:#fdf6ec;font-family:Assistant,Arial,sans-serif;direction:ltr;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#fdf6ec;padding:40px 0;">
    <tr><td align="center">
      <table width="580" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:24px;overflow:hidden;box-shadow:0 8px 40px rgba(100,60,20,0.12);border:1px solid #ede0c8;">
        <tr>
          <td style="background:linear-gradient(135deg,#1a1008,#5c3d1e);padding:40px;text-align:center;">
            <div style="font-size:36px;margin-bottom:10px;">📖</div>
            <img src="https://lifebooksil.com/assets/branding/lifebook-logo.webp" alt="Lifebook" style="height:54px;width:auto;display:block;margin:0 auto 10px;" />
            <div style="font-size:12px;color:#c4a87a;margin-top:5px;letter-spacing:2px;text-transform:uppercase;">Personalized Children's Books</div>
          </td>
        </tr>
        <tr>
          <td style="padding:40px 44px 28px;direction:ltr;text-align:left;">
            <p style="font-family:Assistant,Arial,sans-serif;font-size:28px;color:#3a2810;margin:0 0 14px;line-height:1.2;font-weight:700;">🎉 ${childName}'s book is ready!</p>
            <p style="font-size:16px;color:#7a6048;line-height:1.7;margin:0 0 28px;">Your personalized book has been carefully created and is waiting for you.</p>
            <table cellpadding="0" cellspacing="0" width="100%" style="background:#fdf6ec;border-radius:16px;border:1px solid #ede0c8;margin-bottom:28px;">
              <tr>
                <td style="padding:20px 24px;direction:ltr;text-align:left;">
                  <p style="font-family:Assistant,Arial,sans-serif;font-size:20px;color:#5c3d1e;margin:0 0 4px;">"${bookTitle}"</p>
                  <p style="font-size:14px;color:#8a6240;margin:0 0 14px;font-style:italic;">${bookSub}</p>
                  <table cellpadding="0" cellspacing="0">
                    <tr>
                      <td style="padding-right:24px;">
                        <span style="font-size:11px;color:#c8922a;font-weight:700;letter-spacing:0.8px;">Pages</span><br/>
                        <span style="font-size:15px;color:#3a2810;">${pageCount} illustrated pages</span>
                      </td>
                      <td>
                        <span style="font-size:11px;color:#c8922a;font-weight:700;letter-spacing:0.8px;">Hero</span><br/>
                        <span style="font-size:15px;color:#3a2810;">${childName}</span>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
            <table cellpadding="0" cellspacing="0" style="margin:0 0 32px;">
              <tr>
                <td style="background:linear-gradient(135deg,#e8b84b,#c8922a);border-radius:50px;padding:16px 40px;box-shadow:0 6px 24px rgba(200,146,42,0.35);">
                  <a href="${downloadUrl}" style="font-family:Assistant,Arial,sans-serif;font-size:17px;font-weight:700;color:#ffffff;text-decoration:none;display:block;white-space:nowrap;">Read &amp; Download Your Book →</a>
                </td>
              </tr>
            </table>
            <p style="font-size:13px;color:#b09070;line-height:1.6;margin:0 0 8px;">Or copy the link:</p>
            <p style="font-size:12px;color:#c8922a;word-break:break-all;margin:0 0 32px;background:#fdf6ec;padding:10px 14px;border-radius:10px;border:1px solid #ede0c8;">${downloadUrl}</p>
            <hr style="border:none;border-top:1px solid #f0e4d0;margin:0 0 20px;" />
            <p style="font-size:13px;color:#b09070;line-height:1.7;margin:0;">
              Questions or issues? Just reply to this email and we'll be happy to help.<br/>
              Thank you for creating with Lifebook 💛
            </p>
          </td>
        </tr>
        <tr>
          <td style="background:#fdf6ec;border-top:1px solid #ede0c8;padding:18px 44px;text-align:center;">
            <p style="font-size:12px;color:#c4a87a;margin:0;">
              © 2026 Lifebook · Personalized Children's Books · <a href="${appUrl}/contact.html" style="color:#c8922a;text-decoration:none;">Contact Us</a>
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
      `.trim() : `
<!DOCTYPE html>
<html dir="rtl">
<head><meta charset="UTF-8"/></head>
<body style="margin:0;padding:0;background:#fdf6ec;font-family:Assistant,Arial,sans-serif;direction:rtl;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#fdf6ec;padding:40px 0;">
    <tr><td align="center">
      <table width="580" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:24px;overflow:hidden;box-shadow:0 8px 40px rgba(100,60,20,0.12);border:1px solid #ede0c8;">

        <!-- Header -->
        <tr>
          <td style="background:linear-gradient(135deg,#1a1008,#5c3d1e);padding:40px;text-align:center;">
            <div style="font-size:36px;margin-bottom:10px;">📖</div>
            <img src="https://lifebooksil.com/assets/branding/lifebook-logo.webp" alt="Lifebook" style="height:54px;width:auto;display:block;margin:0 auto 10px;" />
            <div style="font-size:12px;color:#c4a87a;margin-top:5px;letter-spacing:2px;text-transform:uppercase;">ספרי ילדים מותאמים אישית</div>
          </td>
        </tr>

        <!-- Hero message -->
        <tr>
          <td style="padding:40px 44px 28px;direction:rtl;text-align:right;">
            <p style="font-family:Assistant,Arial,sans-serif;font-size:28px;color:#3a2810;margin:0 0 14px;line-height:1.2;font-weight:700;">
              🎉 הספר של ${childName} מוכן!
            </p>
            <p style="font-size:16px;color:#7a6048;line-height:1.7;margin:0 0 28px;">
              הספר המותאם אישית שלכם נוצר בקפידה ומחכה לכם.
            </p>

            <!-- Book info box -->
            <table cellpadding="0" cellspacing="0" width="100%" style="background:#fdf6ec;border-radius:16px;border:1px solid #ede0c8;margin-bottom:28px;">
              <tr>
                <td style="padding:20px 24px;direction:rtl;text-align:right;">
                  <p style="font-family:Assistant,Arial,sans-serif;font-size:20px;color:#5c3d1e;margin:0 0 4px;">"${bookTitle}"</p>
                  <p style="font-size:14px;color:#8a6240;margin:0 0 14px;font-style:italic;">${bookSub}</p>
                  <table cellpadding="0" cellspacing="0">
                    <tr>
                      <td style="padding-left:24px;">
                        <span style="font-size:11px;color:#c8922a;font-weight:700;letter-spacing:0.8px;">עמודים</span><br/>
                        <span style="font-size:15px;color:#3a2810;">${pageCount} עמודים מאוירים</span>
                      </td>
                      <td>
                        <span style="font-size:11px;color:#c8922a;font-weight:700;letter-spacing:0.8px;">הגיבור</span><br/>
                        <span style="font-size:15px;color:#3a2810;">${childName}</span>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>

            <!-- CTA Button -->
            <table cellpadding="0" cellspacing="0" style="margin:0 0 32px;">
              <tr>
                <td style="background:linear-gradient(135deg,#e8b84b,#c8922a);border-radius:50px;padding:16px 40px;box-shadow:0 6px 24px rgba(200,146,42,0.35);">
                  <a href="${downloadUrl}"
                     style="font-family:Assistant,Arial,sans-serif;font-size:17px;font-weight:700;color:#ffffff;text-decoration:none;display:block;white-space:nowrap;">
                    קריאה והורדת הספר →
                  </a>
                </td>
              </tr>
            </table>

            <p style="font-size:13px;color:#b09070;line-height:1.6;margin:0 0 8px;">או העתיקו את הקישור:</p>
            <p style="font-size:12px;color:#c8922a;word-break:break-all;margin:0 0 32px;background:#fdf6ec;padding:10px 14px;border-radius:10px;border:1px solid #ede0c8;">
              ${downloadUrl}
            </p>

            <hr style="border:none;border-top:1px solid #f0e4d0;margin:0 0 20px;" />

            <p style="font-size:13px;color:#b09070;line-height:1.7;margin:0;">
              שאלות או בעיות? פשוט ענו למייל הזה ונשמח לעזור.<br/>
              תודה שיצרתם עם Lifebook 💛
            </p>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="background:#fdf6ec;border-top:1px solid #ede0c8;padding:18px 44px;text-align:center;">
            <p style="font-size:12px;color:#c4a87a;margin:0;">
              © 2026 Lifebook · ספרי ילדים מותאמים אישית · <a href="${appUrl}/contact.html" style="color:#c8922a;text-decoration:none;">צור קשר</a>
            </p>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>
      `.trim()
    });
    if (sendErr) throw new Error(`Resend rejected the send: ${sendErr.message} (${sendErr.name || sendErr.statusCode || "no code"})`);
    console.log("Book ready email sent to:", book.customerEmail);
  } catch(err) {
    // Silent path 2 (fix 2d): still doesn't throw — an email failure must not
    // fail a finished book — but it is no longer one log line. The owner is
    // alerted with the link so the customer can be reached by hand.
    console.error("Failed to send book ready email:", err.message);
    await alertOwnerEmailNotDelivered(book, `Resend send failed: ${err.message}`);
  }
}

// The photo gate endpoint. Three outcomes, never a fourth:
//   pass:true   — the wizard continues to crop.
//   pass:false  — a CONFIDENT no; message carries the reason and a tip.
//   HTTP 503    — the CHECK ITSELF failed (API error, no verdict). Owner rule:
//                 a failed check is a stop with "try again", never a pass. A
//                 gate that passes what it could not inspect is the deleted
//                 STEP 1 all over again.
app.post("/api/photo-check", async (req, res) => {
  const failStop = "לא הצלחנו לבדוק את התמונה כרגע — נסו שוב בעוד רגע.";
  try {
    const photo = (req.body || {}).photo || "";
    if (!photo.startsWith("data:image/")) {
      return res.status(400).json({ status: "error", message: "לא התקבלה תמונה לבדיקה — נסו להעלות שוב." });
    }
    const v = await validateReferencePhoto(photo);
    // No boolean verdict = the check failed, whatever the transport said.
    if (typeof v.is_photograph !== "boolean" ||
        typeof v.usable_as_identity_reference !== "boolean" ||
        typeof v.confident !== "boolean") {
      console.error(`[photo-check] no usable verdict: ${JSON.stringify(v).slice(0, 300)}`);
      return res.status(503).json({ status: "error", message: failStop });
    }
    // The measured rule: reject ONLY on a confident no. Unsure → pass through
    // to the owner's eye (law 1's comparison sheet is the backstop).
    const certainNo = v.confident === true &&
      (v.is_photograph === false || v.usable_as_identity_reference === false);
    console.log(`[photo-check] photo=${v.is_photograph} child=${v.contains_child} face=${v.single_clear_child_face} ` +
      `usable=${v.usable_as_identity_reference} confident=${v.confident} → ${certainNo ? "REJECT" : "pass"} — ${v.reason || ""}`);
    if (certainNo) return res.json({ status: "ok", pass: false, message: photoGateMessage(v) });
    return res.json({ status: "ok", pass: true });
  } catch (err) {
    console.error(`[photo-check] check failed: ${err.message}`);
    return res.status(503).json({ status: "error", message: failStop });
  }
});

app.post("/api/books/create", async (req, res) => {
  try {
    const cleanInput = sanitizeStoryPayload(req.body || {});
    const rawInput   = req.body || {};
    const bookId     = crypto.randomUUID();

    // ── Upload user photos to Supabase Storage (fall back to base64 if upload fails) ──
    let croppedPhotoVal  = cleanInput.croppedPhoto  || "";
    let originalPhotoVal = cleanInput.originalPhoto || "";

    if (croppedPhotoVal.startsWith("data:")) {
      try {
        const url = await uploadImageToStorage(bookId, "cropped-photo.jpg", croppedPhotoVal);
        if (url) croppedPhotoVal = url;
        console.log(`[Create] cropped photo uploaded to Storage: ${url}`);
      } catch (err) {
        console.warn(`[Create] Failed to upload cropped photo to Storage (using base64 fallback): ${err.message}`);
      }
    }

    if (originalPhotoVal.startsWith("data:")) {
      try {
        const url = await uploadImageToStorage(bookId, "original-photo.jpg", originalPhotoVal);
        if (url) originalPhotoVal = url;
        console.log(`[Create] original photo uploaded to Storage: ${url}`);
      } catch (err) {
        console.warn(`[Create] Failed to upload original photo to Storage (using base64 fallback): ${err.message}`);
      }
    }

    const book = {
      bookId,
      // childName is the FIRST name — what the story and title use, exactly as
      // typed (owner ruling 2026-12-15, titles solution א). The full name is a
      // record field for the future dedication screen; it never reaches a
      // model, so it is stored as typed, not brand-sanitized.
      childName:         cleanInput.childName        || "",
      childFullName:     (rawInput.childFullName || "").trim(),
      childAge:          rawInput.childAge            || "",
      childGender:       rawInput.childGender         || "",
      storyIdea:         cleanInput.storyIdea         || "",
      illustrationStyle: cleanInput.illustrationStyle || "Soft Storybook",
      // ENGLISH IS OFF — owner ruling 2026-12-03. Not because English is
      // broken, but because it is UNMEASURED: law 3 (LIFEBOOK_SPEC.md §1ב) is
      // asked for in every language — law3Rules() is phrased relative to "the
      // story's language" — but every checker in law3.js reads Hebrew. So an
      // English book would get the rules requested and nothing enforced: no
      // hard-word list, no sentence-length limit, no emotion-label check, and
      // the replacement stage skipped. The measured gap between asking and
      // enforcing is the whole reason this work exists — on 2026-12-03 the
      // editor, handed requirement 10 in full, fixed ZERO hard words until a
      // blocking check was put behind it. Shipping an English book now would
      // ship exactly the quality the owner rejected.
      //
      // The gate is here, server-side, rather than only in the wizard, because
      // a hidden button is a suggestion and this is a rule.
      // To turn English back on: write the English checkers (word list,
      // sentence splitter, tense and emotion detectors), prove them on real
      // English text the way the Hebrew ones were proved, then delete this line
      // and un-hide the toggle in public/wizard.html.
      language:          "he",
      croppedPhoto:      croppedPhotoVal,
      originalPhoto:     originalPhotoVal,
      customerEmail:     rawInput.customerEmail       || "",
      characterReference:null,
      generatedBook:     null,
      coverImage:        null,
      previewImages:     [],
      fullImages:        [],
      selectedFormat:    "digital",
      selectedPrice:     79,
      paymentStatus:     "pending",
      purchaseUnlocked:  false,
      stripeSessionId:   null
    };

    await insertBook(book);
    return res.json({ status: "ok", bookId });
  } catch (err) {
    return res.status(500).json({ status: "error", message: err?.message || "Failed to create book" });
  }
});

app.patch("/api/books/:bookId", async (req, res) => {
  try {
    const updated = await updateBook(req.params.bookId, req.body || {});
    if (!updated) return res.status(404).json({ status: "error", message: "Book not found" });
    return res.json({ status: "ok", book: updated });
  } catch (err) {
    return res.status(500).json({ status: "error", message: err?.message || "Failed to update book" });
  }
});

// ─── LemonSqueezy: Create Checkout Session ───────────────────────────────────
app.post("/api/create-checkout-session", async (req, res) => {
  try {
    const { bookId } = req.body;
    console.log(`[Checkout] create-checkout-session called with bookId: ${bookId}`);

    if (!bookId) {
      return res.status(400).json({ status: "error", message: "Missing bookId" });
    }

    const book = await getBook(bookId);
    if (!book) {
      return res.status(404).json({ status: "error", message: "Book not found" });
    }

    const apiKey    = process.env.LEMONSQUEEZY_API_KEY;
    const storeId   = process.env.LEMONSQUEEZY_STORE_ID  || "347433";
    const variantId = process.env.LEMONSQUEEZY_VARIANT_ID;
    const appUrl    = process.env.APP_URL || "https://app.lifebooksil.com";

    console.log(`[Checkout] storeId=${storeId} variantId=${variantId} apiKey=${apiKey ? "set" : "MISSING"}`);

    if (!apiKey || !variantId) {
      console.error("[Checkout] Missing LEMONSQUEEZY_API_KEY or LEMONSQUEEZY_VARIANT_ID");
      return res.status(500).json({ status: "error", message: "Payment not configured — missing API key or variant ID" });
    }

    const redirectUrl = `${appUrl}/success.html?bookId=${encodeURIComponent(bookId)}`;
    console.log(`[Checkout] redirect_url: ${redirectUrl}`);

    const requestBody = {
      data: {
        type: "checkouts",
        attributes: {
          checkout_data: { custom: { bookId } },
          product_options: { redirect_url: redirectUrl }
        },
        relationships: {
          store:   { data: { type: "stores",   id: String(storeId)   } },
          variant: { data: { type: "variants",  id: String(variantId) } }
        }
      }
    };

    console.log(`[Checkout] sending to LS API: ${JSON.stringify(requestBody)}`);

    const lsRes = await fetch("https://api.lemonsqueezy.com/v1/checkouts", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type":  "application/vnd.api+json",
        "Accept":        "application/vnd.api+json"
      },
      body: JSON.stringify(requestBody)
    });

    const lsData = await lsRes.json();

    if (!lsRes.ok) {
      console.error("[Checkout] LemonSqueezy API error:", JSON.stringify(lsData));
      return res.status(500).json({ status: "error", message: "Failed to create checkout — LS error: " + JSON.stringify(lsData?.errors || lsData) });
    }

    const checkoutUrl = lsData?.data?.attributes?.url;
    console.log(`[Checkout] checkout URL created: ${checkoutUrl}`);

    if (!checkoutUrl) {
      console.error("[Checkout] No URL in LS response:", JSON.stringify(lsData));
      return res.status(500).json({ status: "error", message: "No checkout URL returned from LemonSqueezy" });
    }

    return res.json({ status: "ok", url: checkoutUrl });
  } catch (err) {
    console.error("[Checkout] Unexpected error:", err.message, err.stack);
    return res.status(500).json({ status: "error", message: err?.message || "Failed to create checkout session" });
  }
});

// ─── LemonSqueezy Webhook ─────────────────────────────────────────────────────
app.post("/webhooks/lemonsqueezy", async (req, res) => {
  console.log("[LS Webhook] received — headers:", JSON.stringify({
    "x-signature":             req.headers["x-signature"],
    "x-lemonsqueezy-signature": req.headers["x-lemonsqueezy-signature"],
    "content-type":            req.headers["content-type"],
  }));

  // LemonSqueezy sends the signature as X-Signature header
  const sig           = req.headers["x-signature"] || req.headers["x-lemonsqueezy-signature"] || "";
  const webhookSecret = process.env.LEMONSQUEEZY_WEBHOOK_SECRET;

  console.log(`[LS Webhook] sig present: ${!!sig}, secret present: ${!!webhookSecret}`);

  if (!webhookSecret) {
    console.error("[LS Webhook] LEMONSQUEEZY_WEBHOOK_SECRET not set — returning 500");
    return res.status(500).send("Webhook secret not configured");
  }

  // Verify HMAC-SHA256 signature
  const digest = crypto.createHmac("sha256", webhookSecret).update(req.body).digest("hex");
  console.log(`[LS Webhook] expected digest: ${digest}, received sig: ${sig}`);

  if (sig !== digest) {
    console.error(`[LS Webhook] signature MISMATCH — rejecting. Got: ${sig} Expected: ${digest}`);
    return res.status(401).send("Invalid signature");
  }

  console.log("[LS Webhook] signature verified ✅ — responding 200 immediately");

  // ── Respond to LemonSqueezy IMMEDIATELY (must be within 5s) ──
  res.status(200).send("ok");

  // ── Process in background ──
  (async () => {
    try {
      const rawBody   = req.body.toString();
      console.log(`[LS Webhook] raw body (first 500 chars): ${rawBody.substring(0, 500)}`);

      const payload   = JSON.parse(rawBody);
      const eventName = payload?.meta?.event_name;
      console.log(`[LS Webhook] event_name: ${eventName}`);

      if (eventName !== "order_created") {
        console.log(`[LS Webhook] ignoring event: ${eventName}`);
        return;
      }

      const customData  = payload?.meta?.custom_data;
      const bookId      = customData?.bookId || customData?.book_id;
      const orderId     = String(payload?.data?.id || "");
      // BUG FIX: extract verified customer email from LemonSqueezy order payload
      // This is the email the customer used at checkout — more reliable than wizard input
      const lsUserEmail = (payload?.data?.attributes?.user_email || "").trim();

      console.log(`[LS Webhook] custom_data: ${JSON.stringify(customData)}`);
      console.log(`[LS Webhook] bookId: ${bookId}, orderId: ${orderId}, lsUserEmail: ${lsUserEmail || "(none)"}`);

      if (!bookId) {
        console.error("[LS Webhook] no bookId found in custom_data — cannot unlock book");
        console.error("[LS Webhook] full meta:", JSON.stringify(payload?.meta));
        return;
      }

      console.log(`[LS Webhook] claiming unlock for book ${bookId}...`);

      // Atomic claim (owner ruling 2026-12-15, group א): only the caller that
      // actually flips the flag sends emails. The verified LS email rides on
      // the winning claim — it fixes the case where the wizard email was blank.
      const extraPatch = { stripeSessionId: orderId };  // reusing existing DB column for LS order ID
      if (lsUserEmail) extraPatch.customerEmail = lsUserEmail;
      const won = await claimUnlock(bookId, extraPatch);

      // Use getBook — need fullImages to check if generation was already complete
      const paidBook = await getBook(bookId);
      if (!paidBook) {
        console.error(`[LS Webhook] could not fetch book after unlock claim: ${bookId}`);
        return;
      }

      if (won) {
        console.log(`[LS Webhook] ✅ book ${bookId} unlocked via LemonSqueezy order ${orderId}${lsUserEmail ? ` — customerEmail updated to: ${lsUserEmail}` : ""}`);
        await sendPaymentConfirmationEmail(paidBook);
        console.log(`[LS Webhook] payment confirmation email sent to: ${paidBook.customerEmail || "(no email)"}`);
      } else {
        console.log(`[LS Webhook] book ${bookId} was already unlocked — replay or parallel unlock; no emails from this call`);
      }

      // Law 1.2: every illustration must exist, cover included. The old
      // `pages.length - 2` tolerance (fixed-bug #48) is gone — see
      // missingIllustrations(). If anything is missing the email is not sent
      // here; generate-full STEP 5 decides between "ready" and "failed".
      //
      // The missing check runs even on a lost claim ON PURPOSE: a replay of a
      // paid-but-stranded book is a second chance to rescue it, and
      // resumeAfterPayment is idempotent (it measures before it draws, and an
      // in-process guard blocks doubles).
      const missing = missingIllustrations(paidBook);
      console.log(`[LS Webhook] book ${bookId} — missing=${missing.length ? missing.join(",") : "nothing"}`);
      if (!missing.length) {
        if (won) {
          console.log(`[LS Webhook] book ${bookId} was complete at payment time — sending book ready email`);
          await sendBookReadyEmail(paidBook);
          console.log(`[LS Webhook] book ready email sent ✅`);
        }
      } else {
        // The fourth and last unlock path. Legacy orders only, but the split
        // leaves every unpaid book three illustrations short, so all four have
        // to resume or one of them strands a paying customer.
        console.log(`[LS Webhook] book ${bookId} missing ${missing.length} illustration(s) — starting the post-payment continuation`);
        resumeAfterPayment(bookId, "lemonsqueezy order");
      }
    } catch (err) {
      console.error("[LS Webhook] processing failed:", err.message, err.stack);
    }
  })();
});


// ─── Format detection + shipping extraction (Shopify orders/paid) ────────────
// Determine which format was bought from the order's line-item variant IDs.
// Falls back to "digital" so the existing behaviour is the default for anything
// that doesn't explicitly match the printed/bundle variant.
function detectOrderFormat(payload) {
  const variantIds = (payload?.line_items || []).map(i => String(i?.variant_id || ""));
  if (SHOPIFY_VARIANT_BUNDLE  && variantIds.includes(String(SHOPIFY_VARIANT_BUNDLE)))  return "bundle";
  if (SHOPIFY_VARIANT_PRINTED && variantIds.includes(String(SHOPIFY_VARIANT_PRINTED))) return "printed";
  return "digital";
}

// Pull shipping details (incl. phone) from a Shopify orders/paid payload.
function extractShipping(payload) {
  const s = payload?.shipping_address || payload?.customer?.default_address || {};
  const name = [s.first_name, s.last_name].filter(Boolean).join(" ").trim()
    || [payload?.customer?.first_name, payload?.customer?.last_name].filter(Boolean).join(" ").trim();
  const address = [s.address1, s.address2].filter(Boolean).join(" ").trim();
  return {
    name,
    phone:   (s.phone || payload?.phone || payload?.customer?.phone || "").trim(),
    email:   (payload?.email || payload?.contact_email || "").trim(),
    address,
    city:    (s.city || "").trim(),
    zip:     (s.zip || "").trim(),
    country: (s.country_code || s.country || "IL").trim(),
  };
}

// ─── Print readiness: wait for the digital pipeline to finish ────────────────
// A paid webhook can land while generate-full is still writing page images
// (seen in production on order 7255021748470: the webhook fired ~40s before the
// last 5 illustrations were uploaded, so the print run read a half-written book).
// Reads only the small columns — full_images holds Storage URLs, not blobs.
async function readPrintReadiness(bookId) {
  const { data, error } = await supabase
    .from("books")
    .select("cover_image, full_images, generated_book")
    .eq("book_id", bookId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return { found: false, ready: false, have: 0, need: 0, hasCover: false };
  const need = data.generated_book?.pages?.length || 0;
  const have = (data.full_images || []).filter(Boolean).length;
  const hasCover = !!data.cover_image;
  return { found: true, ready: need > 0 && have >= need && hasCover, have, need, hasCover };
}

// Poll until every illustration + the cover exist, or the timeout expires.
// Returns true when ready. Safe to call on an already-finished book (returns on
// the first check). Runs only in the print track — never in the digital path.
async function waitForBookPrintReady(bookId, { timeoutMs = 12 * 60 * 1000, intervalMs = 10 * 1000, label = "" } = {}) {
  const started = Date.now();
  let last = null;
  while (true) {
    last = await readPrintReadiness(bookId);
    if (last.ready) {
      const waited = ((Date.now() - started) / 1000).toFixed(0);
      console.log(`[print] ${label}book ${bookId} ready for print — ${last.have}/${last.need} illustrations + cover (waited ${waited}s)`);
      return true;
    }
    if (Date.now() - started >= timeoutMs) {
      console.error(
        `[print] ${label}book ${bookId} NOT ready after ${(timeoutMs / 1000).toFixed(0)}s — ` +
        `${last.have}/${last.need} illustrations, cover=${last.hasCover ? "yes" : "MISSING"}. ` +
        `Giving up; the print order row is kept for a manual "generate PDFs" retry.`
      );
      return false;
    }
    console.log(`[print] ${label}book ${bookId} still generating — ${last.have}/${last.need} illustrations, cover=${last.hasCover ? "yes" : "no"} — waiting ${intervalMs / 1000}s`);
    await new Promise(r => setTimeout(r, intervalMs));
  }
}

// Generate the two print PDFs for an existing print_orders row, upload them to
// Storage and record the URLs. NEVER touches Bookpod. Shared by the webhook and
// by the admin "generate PDFs" retry button. Throws on failure.
async function generateAndStorePrintPdfs(rec) {
  const { gen } = await loadPrintModules();
  const content = await gen.generatePrintPDF(rec.bookId, {});
  // The flat cover carries the spine, and its width is a function of the page
  // count — so the content file is built first and its count handed over.
  const cover   = await gen.generateCoverPDF(rec.bookId, { pageCount: content.pages });
  const contentPdfUrl = await uploadPdfToStorage(rec.bookId, "content", content.outputPath);
  const coverPdfUrl   = await uploadPdfToStorage(rec.bookId, "cover",   cover.outputPath);
  await updatePrintOrder(rec.id, { contentPdfUrl, coverPdfUrl });
  return { contentPdfUrl, coverPdfUrl };
}

// Register a printed/bundle order: dedup, generate the 2 PDFs, upload for review,
// and STOP at the admin-approval station. NEVER calls Bookpod here — the owner's
// manual "approve & send to print" click is the only path to Bookpod.
async function registerPrintOrder(bookId, orderId, format, payload) {
  // Dedup net #1: internal check by Shopify order id.
  const existing = await getPrintOrderByShopifyId(orderId);
  if (existing) {
    console.log(`[print] order ${orderId} already registered (id=${existing.id}) — skipping`);
    return;
  }
  const shipping = extractShipping(payload);
  // Insert FIRST (status=awaiting_admin_approval). Dedup net #2 = UNIQUE(shopify_order_id).
  const rec = await insertPrintOrder({ bookId, shopifyOrderId: orderId, format, shipping });
  if (!rec) { console.log(`[print] order ${orderId} lost insert race — skipping`); return; }
  console.log(`[print] registered order ${orderId} (${format}) — waiting for the book to finish generating...`);

  // The customer can pay while generate-full is still running. Never start the
  // print run on a half-written book — it wastes upscaling credits and dies.
  const ready = await waitForBookPrintReady(bookId, { label: `order ${orderId}: ` });
  if (!ready) return;   // reason already logged; row stays for the retry button

  console.log(`[print] order ${orderId}: generating PDFs...`);
  try {
    const { contentPdfUrl, coverPdfUrl } = await generateAndStorePrintPdfs(rec);
    console.log(`[print] order ${orderId}: PDFs ready — content=${contentPdfUrl} cover=${coverPdfUrl} (awaiting admin approval)`);
  } catch (err) {
    console.error(`[print] order ${orderId}: PDF generation failed — ${err.message}. Row kept for manual retry.`);
  }
}

// ─── Shopify Webhook (orders/paid) ───────────────────────────────────────────
app.post("/webhooks/shopify", async (req, res) => {
  console.log("[Shopify Webhook] received");

  const sig           = req.headers["x-shopify-hmac-sha256"] || "";
  const webhookSecret = process.env.SHOPIFY_WEBHOOK_SECRET;

  if (!webhookSecret) {
    console.error("[Shopify Webhook] SHOPIFY_WEBHOOK_SECRET not set — returning 500");
    return res.status(500).send("Webhook secret not configured");
  }

  // Shopify signs with HMAC-SHA256, base64-encoded
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body));
  const digest = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("base64");
  let valid = false;
  try {
    valid = sig.length > 0 && crypto.timingSafeEqual(Buffer.from(digest), Buffer.from(sig));
  } catch (e) { valid = false; }

  if (!valid) {
    console.error("[Shopify Webhook] signature MISMATCH — rejecting");
    return res.status(401).send("Invalid signature");
  }

  console.log("[Shopify Webhook] signature verified — responding 200 immediately");
  res.status(200).send("ok");

  // ── Process in background (same pattern as LemonSqueezy webhook) ──
  (async () => {
    try {
      const payload = JSON.parse(rawBody.toString());
      const orderId = String(payload?.id || "");
      const shopifyEmail = (payload?.email || payload?.contact_email || "").trim();

      // book_id arrives via cart attributes -> order note_attributes
      const noteAttrs = payload?.note_attributes || [];
      const attr = noteAttrs.find(a => {
        const n = (a?.name || "").toLowerCase();
        return n === "book_id" || n === "bookid";
      });
      const bookId = attr?.value;

      const format = detectOrderFormat(payload);
      console.log(`[Shopify Webhook] orderId: ${orderId}, bookId: ${bookId}, format: ${format}, email: ${shopifyEmail || "(none)"}`);

      if (!bookId) {
        console.error("[Shopify Webhook] no book_id in note_attributes:", JSON.stringify(noteAttrs));
        return;
      }

      // Owner ruling 2026-12-15: two products only, and the printed book
      // INCLUDES the digital version as a gift — so every paid format unlocks
      // digital access. "bundle" survives only as a legacy value on old orders
      // and behaves like printed (it always granted both).
      const hasPrint = (format === "printed" || format === "bundle");

      // ── Digital track (ALL formats): atomic claim + the two-email path ──
      // Owner ruling 2026-12-15 (group א): claimUnlock wins exactly once per
      // book, so a replayed webhook or two parallel deliveries of the same
      // order send ZERO duplicate emails.
      {
        const extraPatch = { stripeSessionId: orderId };  // reusing existing DB column for Shopify order ID
        if (shopifyEmail) extraPatch.customerEmail = shopifyEmail;
        const won = await claimUnlock(bookId, extraPatch);

        const paidBook = await getBook(bookId);
        if (!paidBook) {
          console.error(`[Shopify Webhook] could not fetch book after unlock claim: ${bookId}`);
        } else {
          if (won) {
            console.log(`[Shopify Webhook] book ${bookId} unlocked via Shopify order ${orderId}`);
            await sendPaymentConfirmationEmail(paidBook);
            console.log(`[Shopify Webhook] payment confirmation email sent`);
          } else {
            console.log(`[Shopify Webhook] book ${bookId} was already unlocked — replay or parallel unlock; no emails from this call`);
          }

          // Law 1.2 — all illustrations or nothing. See missingIllustrations().
          // Checked even on a lost claim: a replay of a paid-but-stranded book
          // is a rescue opportunity, and resumeAfterPayment is idempotent.
          const missing = missingIllustrations(paidBook);
          console.log(`[Shopify Webhook] missing=${missing.length ? missing.join(",") : "nothing"}`);
          if (!missing.length) {
            if (won) {
              await sendBookReadyEmail(paidBook);
              console.log(`[Shopify Webhook] book ready email sent`);
            }
          } else {
            // The payment split (owner ruling 2026-12-10) makes this the normal
            // case, not the exception: an unpaid book deliberately stops after
            // the preview three, so the ten remaining illustrations are drawn
            // HERE, now that the money has arrived. Not awaited — Shopify has
            // already had its 200 and the illustrations take minutes.
            console.log(`[Shopify Webhook] book ${bookId} missing ${missing.length} illustration(s) — starting the post-payment continuation`);
            resumeAfterPayment(bookId, `shopify order ${orderId}`);
          }
        }
      }

      // ── Print track (printed + legacy bundle): register + generate PDFs, stop at approval ──
      if (hasPrint) {
        await registerPrintOrder(bookId, orderId, format, payload);
      }
    } catch (err) {
      console.error("[Shopify Webhook] processing failed:", err.message, err.stack);
    }
  })();
});

// ─── Gumroad Webhook ──────────────────────────────────────────────────────────
// Gumroad sends application/x-www-form-urlencoded pings (not JSON, no HMAC).
// The bookId is stored in the `referrer` field (set via ?referral=BOOKID in checkout URL).
app.post("/webhooks/gumroad", express.urlencoded({ extended: false, limit: "25mb" }), async (req, res) => {
  console.log("[Gumroad Webhook] received — body keys:", Object.keys(req.body || {}));

  // Respond immediately so Gumroad doesn't retry
  res.status(200).send("ok");

  (async () => {
    try {
      const body        = req.body || {};
      const bookId      = (body.referrer || "").trim();
      const email       = (body.email    || "").trim();
      const saleId      = (body.sale_id  || body.order_id || "").trim();

      console.log(`[Gumroad Webhook] bookId (referrer): ${bookId || "(none)"}, email: ${email || "(none)"}, saleId: ${saleId || "(none)"}`);

      if (!bookId) {
        console.error("[Gumroad Webhook] no bookId in referrer field — cannot unlock book");
        return;
      }

      console.log(`[Gumroad Webhook] claiming unlock for book ${bookId}...`);

      // Atomic claim — owner ruling 2026-12-15 (group א). See claimUnlock().
      const extraPatch = { stripeSessionId: saleId };  // reusing existing column for Gumroad sale ID
      if (email) extraPatch.customerEmail = email;
      const won = await claimUnlock(bookId, extraPatch);

      const paidBook = await getBook(bookId);
      if (!paidBook) {
        console.error(`[Gumroad Webhook] could not fetch book after unlock claim: ${bookId}`);
        return;
      }

      if (won) {
        console.log(`[Gumroad Webhook] ✅ book ${bookId} unlocked${email ? ` — customerEmail: ${email}` : ""}`);
        await sendPaymentConfirmationEmail(paidBook);
        console.log(`[Gumroad Webhook] payment confirmation email sent to: ${paidBook.customerEmail || "(no email)"}`);
      } else {
        console.log(`[Gumroad Webhook] book ${bookId} was already unlocked — replay or parallel unlock; no emails from this call`);
      }

      // Law 1.2 — all illustrations or nothing. See missingIllustrations().
      // Checked even on a lost claim: resumeAfterPayment is idempotent and a
      // replay of a paid-but-stranded book is a rescue opportunity.
      const missing = missingIllustrations(paidBook);
      console.log(`[Gumroad Webhook] book ${bookId} — missing=${missing.length ? missing.join(",") : "nothing"}`);

      if (!missing.length) {
        if (won) {
          console.log(`[Gumroad Webhook] book ${bookId} was complete at payment time — sending book ready email`);
          await sendBookReadyEmail(paidBook);
          console.log(`[Gumroad Webhook] book ready email sent ✅`);
        }
      } else {
        // Same continuation as the Shopify path — see resumeAfterPayment().
        // This webhook serves legacy orders only, but a legacy order that pays
        // and gets three illustrations is no less stranded than a live one.
        console.log(`[Gumroad Webhook] book ${bookId} missing ${missing.length} illustration(s) — starting the post-payment continuation`);
        resumeAfterPayment(bookId, `gumroad sale ${saleId || "(none)"}`);
      }
    } catch (err) {
      console.error("[Gumroad Webhook] processing failed:", err.message, err.stack);
    }
  })();
});

// ─── Unlock endpoint (owner-only) ────────────────────────────────────────────
// Owner ruling 2026-12-15 (group א): this was the open door — anyone with a
// bookId could POST here and get a paid book for free. It is now behind the
// same admin JWT as the print approval station (requireAdminAuth: 503 when no
// ADMIN_JWT_SECRET is configured, 401 without/with a bad token). The owner
// path is login → Bearer token, exactly like print-orders.html.
app.post("/api/books/:bookId/unlock", requireAdminAuth, async (req, res) => {
  try {
    // Atomic claim — see claimUnlock(). A second unlock of the same book (or
    // two parallel ones) loses the claim and sends zero emails.
    const won = await claimUnlock(req.params.bookId);
    const unlockedBook = await getBook(req.params.bookId);
    if (!unlockedBook) return res.status(404).json({ status: "error", message: "Book not found" });

    try {
      // Law 1.2 — cover counts too. See missingIllustrations().
      const stillMissing = missingIllustrations(unlockedBook);
      if (won) {
        await sendPaymentConfirmationEmail(unlockedBook);
        if (!stillMissing.length) {
          await sendBookReadyEmail(unlockedBook);
          console.log(`Unlock: both emails sent to ${unlockedBook?.customerEmail}`);
        }
      } else {
        console.log(`Unlock: book ${req.params.bookId} was already unlocked — replay; no emails from this call`);
      }
      if (stillMissing.length) {
        // The manual unlock is also a payment as far as the split is concerned
        // — it is the route a local or recovered book takes to its last ten
        // illustrations. Runs even on a lost claim: resumeAfterPayment is
        // idempotent, and a stranded paid book deserves the rescue.
        console.log(`Unlock: ${stillMissing.length} illustration(s) missing — starting the post-payment continuation`);
        resumeAfterPayment(req.params.bookId, "manual unlock");
      }
    } catch (emailErr) {
      console.error("Failed to send emails on unlock:", emailErr.message);
    }

    return res.json({ status: "ok", alreadyUnlocked: !won, book: unlockedBook });
  } catch (err) {
    return res.status(500).json({ status: "error", message: err?.message || "Failed to unlock book" });
  }
});

// ─── Template prompt builder ───────────────────────────────────────────────────
// Fetches a story_template row and fills all {{placeholders}} generically.
// Returns a ready-to-send prompt string, or null if template not found/inactive.
//
// HOW IT WORKS:
// 1. Build a values map from all inputs fields (childName, allergyType, dadName, etc.)
// 2. For each key in tmpl.variations, resolve inputs[key] against the map,
//    then store as {{key + "Variant"}} in the values map. Sub-placeholders
//    inside the resolved variation text (e.g. {{allergyOther}}) are expanded too.
// 3. Add computed fields: genderNote, characterSummary, promptCore.
// 4. Replace every {{key}} in the skeleton with its value. Unknown keys → "".
//
// Adding a new template = INSERT into story_templates only. No code change needed.
//
// ── OLD VERSION (kept for rollback) ──────────────────────────────────────────
// async function buildTemplateStoryPrompt_OLD(templateSlug, inputs, characterSummary, promptCore) {
//   ... (template-specific allergyVariant + dadRoleVariant hardcoded) ...
// }
// ─────────────────────────────────────────────────────────────────────────────
// The characterSummary and promptCore parameters were removed on 2026-12-02
// (law 1.3): there is no longer anything to pass, because no description of the
// child is produced at all. The {{characterSummary}} / {{promptCore}}
// placeholders still resolve — see step 3 — but to a pointer at the photograph.
async function buildTemplateStoryPrompt(templateSlug, inputs, bookLanguage) {
  const { data: tmpl, error } = await supabase
    .from("story_templates")
    .select("story_skeleton, variations, input_schema, character_bible")
    .eq("slug", templateSlug)
    .eq("active", true)
    .single();

  if (error || !tmpl) {
    console.warn(`[template] slug="${templateSlug}" not found or inactive — falling back to custom mode`);
    return null;
  }

  // Step 1: seed values map from all inputs
  const vals = {};
  for (const [k, v] of Object.entries(inputs || {})) {
    vals[k] = String(v ?? "");
  }

  // Step 2: resolve each variation key → store as {{key + "Variant"}}
  // e.g. variations.allergyType["בוטנים"] = "אלרגיה לבוטנים"  → vals.allergyTypeVariant
  // Sub-placeholders inside the resolved text (e.g. {{allergyOther}}) are expanded
  // using the current vals map.
  const variations = tmpl.variations || {};
  for (const [varKey, varMap] of Object.entries(variations)) {
    if (varMap && typeof varMap === "object") {
      const chosen  = vals[varKey] || "";
      let resolved  = varMap[chosen] || chosen || "";
      // expand sub-placeholders (e.g. {{allergyOther}}, {{childName}})
      resolved = resolved.replace(/\{\{(\w+)\}\}/g, (_, k) => vals[k] ?? "");
      vals[varKey + "Variant"] = resolved;
    }
  }

  // Step 3: computed fields
  vals.genderNote = (inputs.childGender === "ילד")
    ? "הילד הוא בן — השתמש בלשון זכר לאורך כל הסיפור."
    : "הילדה היא בת — השתמש בלשון נקבה לאורך כל הסיפור.";
  // Law 1.3 (owner ruling 2026-12-02): the writing model is never told what the
  // child looks like. Both of these used to carry the photo-derived description —
  // characterSummary the DNA summary, promptCore the full HAIR/SKIN/EYES (exact)
  // block — straight into the skeleton, and from there into the imagePrompts the
  // edit call uses verbatim. The placeholders stay supported, because the
  // skeletons live in the DB and may still reference them, but they now resolve
  // to a pointer at the photograph instead of a description of it.
  vals.characterSummary = IDENTITY_POINTER;
  vals.promptCore       = IDENTITY_POINTER;

  // Step 4: replace every {{key}} in the skeleton; unknown keys → ""
  const filledSkeleton = tmpl.story_skeleton.replace(/\{\{(\w+)\}\}/g, (_, k) => vals[k] ?? "");

  // Prepend writing rules automatically — no {{writingRules}} needed in any skeleton
  const langRule = (bookLanguage || "he") === "en"
    ? "- Language: Write the ENTIRE story in English only."
    : `- Language: ${HEBREW_LANGUAGE_RULE}\n- כתוב עברית טבעית ומדוברת כפי שהורה ישראלי מקריא לילדו; הימנע מתרגומי־מילה ומצירופים לא טבעיים (כמו \'זה יומנו\').`;
  // Owner ruling 2026-12-03: **law 3 applies to every book**, so the template
  // path gets the identical rules block as the wizard — the same law3Rules()
  // call, not a copy of it. The old hand-written block was DELETED, not
  // overridden: like the wizard's, it asked for the opposite of requirements 2
  // and 4 ("כתוב מה הילד מרגיש וחושב", "שאלות, קריאות") and set a page length
  // that requirement 8 contradicts.
  //
  // The previous note here said the emotion rule was deliberately NOT copied to
  // templates, because dad-hero and ethiopia-roots name emotions in their plot
  // beats and it "would argue with the skeleton". That reasoning is now
  // overruled, and the reason it was wrong is worth keeping: a skeleton naming
  // an emotion as a PLOT BEAT ("the child is afraid of the dark") is not the
  // same thing as the PROSE labelling the feeling ("he felt afraid"). Law 3
  // bans the second, never the first — requirement 2 asks for the emotion to be
  // shown in action, which is exactly what a beat like that needs. There was no
  // conflict to protect the skeletons from.
  //
  // What a template book still does NOT get is any check: the skeletons set
  // their own page structure in the DB, so the measured gates below run on the
  // wizard path only. A template book gets law 3 asked for, not enforced.
  const writingRules = `${law3Rules(inputs.childAge || "", inputs.childGender || "", bookLanguage, inputs.childName || "")}\n\n${langRule}`;

  // The hands and outfit rules, shared verbatim with the wizard prompt rather
  // than copied, so the two modes cannot drift. Both earned their place here by
  // the same test the tense rule passed and the emotion rule failed: do they
  // argue with the skeletons? They do not — none of the three (dad-hero,
  // allergy-hero, ethiopia-roots) says anything about hands or clothing.
  // The hands rule in particular HAS to be here, because the prohibition it
  // answers is not mode-specific: NO_EXTRAS is appended by buildStyleLock, so
  // template illustrations are already forbidden to invent a prop. Without it a
  // template book gets the prohibition without the instruction that makes it
  // survivable, and empty hands come back drawn empty and awkward.
  // Note the one thing template mode does NOT get: the "outfit" and
  // "coverMoment" JSON fields. Those require the response schema, which lives in
  // each skeleton in the DB, not in code. Templates therefore get outfit
  // CONSISTENCY (the same phrase repeated into every imagePrompt) but not the
  // stored outfit that survives a single-page regeneration.
  // English, like the imagePrompts themselves.
  const handsRule = `\n\nIllustration instruction rules:\n${HANDS_RULE}\n${OUTFIT_RULE}`;

  // The sample page sits between the rules and the skeleton, i.e. AFTER law 3
  // and BEFORE the plot: it demonstrates the manner law 3 asks for, and the
  // skeleton that follows supplies the plot it must not copy. It is part of the
  // configuration the owner approved (arm `example`), and law 3 applies to every
  // book — so the template path gets it from the same function the wizard uses.
  const prompt = `${writingRules}${handsRule}\n${law3SampleBlock(bookLanguage)}\n${filledSkeleton}`;

  // skinToneSource: "child" (default) or "fixed" (template overrides child's skin tone)
  const skinToneSource = tmpl.input_schema?.skinToneSource || "child";

  // character_bible: resolved character descriptions keyed by Hebrew role name
  // Values may contain "derived from child photo" (filled at runtime) or fixed strings
  const characterBible = tmpl.character_bible || null;

  return { prompt, skinToneSource, characterBible };
}

// ─── Generate Full Book (story + cover + images) — fires in background ────────
// The whole generation run, as a named function rather than an anonymous IIFE
// inside the route. Two callers need the identical code: the customer route
// below, and the single-page regeneration route (law 1.2 — a page that failed
// must be reproducible without rebuilding the book). The run is already
// resume-safe — STEP 1 is skipped when characterReference exists, STEP 2 when
// the story exists, and every illustration slot that is already filled is
// skipped — so clearing one slot and calling this again regenerates exactly
// that one illustration, through the same prompts and the same laws.
// (Body indentation is unchanged from the IIFE on purpose, so the diff shows
// the move and nothing else.)
// ── What the customer is told is happening, and it is true ───────────────────
// The waiting screen used to INFER the stage from what had reached the DB, and
// after the law-3 work that inference became a lie in the one place it is most
// visible. `generatedBook` is written once, AFTER the editor and the
// replacement rounds, so during write → edit → fix — three to five reasoning
// calls, minutes, the longest single stretch of the whole pipeline — the
// database still says "no story" and the tracker still says "writing the
// story". That is the frozen bar: not a broken animation, a missing fact.
//
// So the server states its stage instead of letting the client guess. In
// memory, not in the DB: generation runs in a background task in THIS process,
// so a Map is exactly as current as the work itself and needs no migration. A
// restart loses the entry — and also kills the generation it described, so
// there is nothing to be stale about.
const genStage = new Map();
function setGenStage(bookId, stage, detail = "") {
  genStage.set(bookId, { stage, detail, at: Date.now() });
  // Also appended to disk, one JSON line per transition. The Map dies with the
  // process — proved 2026-12-15, when the reason a book failed existed ONLY in
  // the memory of a server nobody knew was running. And without a persisted
  // trail, the waiting screen's time estimates cannot be measured from real
  // books — they would be invented, which the owner forbade. Append-only,
  // local, free; a failed write must never cost a book.
  try {
    fs.appendFileSync(
      path.join(__dirname, "tools", "debug", "stage-times.jsonl"),
      JSON.stringify({ bookId, stage, detail, at: new Date().toISOString() }) + "\n"
    );
  } catch { /* paper only */ }
}
// Dropped an hour after the last update. A book takes minutes; anything older
// is a finished or dead run, and the client falls back to reading the DB.
setInterval(() => {
  const cutoff = Date.now() - 60 * 60 * 1000;
  for (const [id, v] of genStage) if (v.at < cutoff) genStage.delete(id);
}, 10 * 60 * 1000).unref();

// ─── The cover scene prompt ──────────────────────────────────────────────────
// Law 1.1: the cover is an illustration of the child too. It therefore comes
// from images.edit on the reference photo, exactly like a page. The old
// text-to-image cover branch (images.generate from promptCore words) is
// deleted: it was the one route in the live pipeline that could still ship a
// cover showing a child nobody recognises, and it broke law 1.3 as well by
// describing the appearance in words.
//
// Owner ruling 2026-12-03: the cover is ONE moment from the story, and the hero
// appears on it exactly once. The previous version interpolated the WHOLE
// storyIdea into a single cover prompt — and since a story idea routinely
// describes several scenes (a kite by day, stars at night, a kitchen), the
// model obligingly drew all of them: the 2026-12-03 test cover carried a large
// portrait plus three inset vignettes, four instances of the same child. The
// old tail said "No character sheet, no multiple poses", which forbids a pose
// grid but says nothing about a montage, so it was satisfied and silent. Both
// halves are fixed here — the scene comes from the writer's single chosen
// coverMoment, and the ban below names montage, collage, vignettes and
// repeated figures.
//
// It reads exactly two story fields, `coverMoment` and `outfit`, and no page
// text. That is what makes the early start legal — see `earlyCover`.
// Owner ruling 2026-12-13, item 3 — the cover of 58ed6731 and its page 8 were
// the same drawing. The cover's own composition is now declared by the writer
// (coverFromPage, coverAngle — law4.js) and spliced in here by
// coverCompositionSentence: the camera, the figures facing the reader, and the
// upper third kept clear for the title. Empty string when no legal angle was
// declared, which law 4 blocks on before this function is ever reached on a
// wizard book; a template book has no law 4 and keeps today's behaviour exactly.
function buildCoverScenePrompt(styleLock, story) {
  const coverMoment = story?.coverMoment || "";
  const coverOutfit = story?.outfit || "";
  const composition = coverCompositionSentence(story);
  const coverScene = coverMoment
    ? `${coverMoment}${coverOutfit && !coverMoment.includes(coverOutfit) ? ` The hero is wearing ${coverOutfit}.` : ""} This is the cover illustration of a children's storybook: one single scene, warm and inviting.`
    : `The child is the hero of a children's storybook cover, shown in ONE single scene from the story${coverOutfit ? `, wearing ${coverOutfit}` : ""}. Beautiful cover composition, warm magical atmosphere.`;
  // "Compose the frame freely" is gone on purpose. It is one of the two phrasings
  // LIFEBOOK_SPEC.md §1א names as the invitation that produced an invented ice
  // cream, and it now also contradicts the title band the sentence above asks
  // for. The 2:3 half of it — that the scene may use the whole height — stays.
  return `${styleLock} ${coverScene}${composition ? ` ${composition}` : ""} ONE scene only: the hero appears EXACTLY ONCE in the image. NO montage, NO collage, NO inset panels, NO vignettes, NO split panels, NO repeated figures, no character sheet, no multiple poses. Portrait orientation. The scene may use the full height of the portrait. The child's full head, hair, and shoulders visible with clear space above; never cropped at the top. No English text or signs; any visible signage should be blank or in Hebrew. NO text, letters, words, numbers, captions, titles, watermarks, logos, or speech bubbles inside the image.`;
}

// ─── The duplicate-generation lock — owner mandate 2026-12-16 ────────────────
// "שתי קריאות זהות = ספר אחד, לא שניים." Every route that generates — the
// public generate-full endpoint, resumeAfterPayment, regenerate-page, the
// admin delegate — funnels through runBookGeneration, so the lock lives HERE,
// at the single entry, for the same reason the resume refusal does. The check
// and the add are synchronous (no await between them), so two parallel
// requests cannot both pass: node runs them one after the other, the first
// takes the lock, the second sees it.
//
// A duplicate is IGNORED, not queued: the run already in flight is producing
// exactly the book the duplicate asked for. Sequential duplicates (the first
// run already finished) proceed into runBookGenerationInner and draw nothing —
// it skips every illustration that already exists — so "one book, not two"
// holds in both orderings. The lock is in-process only, which is sufficient:
// this engine is a single local process, and across restarts the resume-safety
// just described is the guard.
const generating = new Set();
function generationInFlight(bookId) { return generating.has(bookId); }
async function runBookGeneration(bookId, opts = {}) {
  if (generating.has(bookId)) {
    console.warn(`generate-full [${bookId}]: DUPLICATE IGNORED — a generation for this book is already running in this process. Two identical calls make one book, not two.`);
    return;
  }
  generating.add(bookId);
  try {
    return await runBookGenerationInner(bookId, opts);
  } finally {
    generating.delete(bookId);
  }
}

async function runBookGenerationInner(bookId, opts = {}) {
    try {
      const book = await getBook(bookId);
      if (!book) { console.error("generate-full: book not found", bookId); return; }

      // ── The resume refusal ─────────────────────────────────────────────────
      // Owner ruling 2026-12-14. A book stopped by a quality gate carries its
      // story in the DB and empty page slots — exactly the shape a legitimate
      // resume run looks for. So before this ruling, every resume route
      // (payment webhooks, manual unlock, final-check draw, a plain re-POST)
      // would skip STEP 2, skip both gates with it, and illustrate the very
      // story the gate refused. A stop that can be walked around is not a stop.
      //
      // Refused HERE, at the single entry everything funnels through, rather
      // than in each caller. `dumpPromptsOnly` stays allowed: it returns before
      // any model call and spends nothing — it is how a blocked book gets
      // inspected. The way forward for a blocked book is a rewritten story,
      // not a resume: clear generatedBook deliberately, or make a new book.
      // The throw carries qualityGate so the catch below keeps the status as
      // blocked_by_quality_gate instead of downgrading it to plain "failed".
      if (book.generatedBook?.generationStatus === "blocked_by_quality_gate" && !opts.dumpPromptsOnly) {
        const e = new Error(`REFUSED to resume: this book was stopped by a quality gate (${book.generatedBook.qualityGate || "unrecorded gate"}) and its story must be rewritten, not illustrated. Clear generatedBook deliberately or create a new book.`);
        e.qualityGate = book.generatedBook.qualityGate || "resume refusal";
        throw e;
      }

      console.log(`generate-full [${bookId}]: START — child: ${book.childName}, style: ${book.illustrationStyle}`);

      const childName         = book.childName         || "The Child";
      const childAge          = book.childAge          || "5";
      const childGender       = book.childGender       || "not specified";
      const storyIdea         = book.storyIdea         || "a magical adventure";
      const illustrationStyle = book.illustrationStyle || "Soft Storybook";
      const croppedPhoto      = book.croppedPhoto      || book.originalPhoto || "";
      const safeStyle         = resolveStyle(illustrationStyle);
      const t0 = Date.now();
      const elapsed = () => `+${Math.round((Date.now()-t0)/1000)}s`;
      const bookLanguage = book.language || "he";
      const isHebrewBook = bookLanguage === "he" || /[\u0590-\u05FF]/.test(childName + storyIdea);
      console.log(`generate-full [${bookId}]: language=${bookLanguage} (isHebrew=${isHebrewBook}) — imagePrompts always in English`);

      // The cover, started under the editor and collected in STEP 3+4a. Null on
      // a resume run, where the story already exists and the editing stage it
      // was meant to overlap with never runs. Declared out here because the
      // start is inside the STEP 2 block and the collection is not.
      let earlyCover = null;
      // The prompt the early cover was actually drawn from, kept so the claim
      // "the editing stage cannot change the cover" is CHECKED on every book
      // rather than argued once in a comment. See the collection site.
      let earlyCoverPrompt = "";

      // ── STEP 1 is gone — owner ruling 2026-12-07 ────────────────────────────
      // It was a paid gpt-4o-mini VISION call that described the child's hair,
      // skin, eyes, face and apparent age, stored as `characterReference`.
      //
      // Law 1.3 (2026-12-02) stopped every consumer of it: the two derived
      // fields that used to reach image prompts — characterPromptCore and
      // skinToneDescription — were deleted, and the writer prompt never read
      // characterDNA. From that day the call was a paid write to a column
      // nothing read. Checked before deleting, because a vision call *could*
      // have been the only thing validating the upload:
      //   · it returns no verdict — no "is a child present", no "is the photo
      //     usable". Eight free-text fields, nothing to branch on;
      //   · nothing branched on it. Repo-wide, the only readers were the
      //     waiting screen (existence only, as a fallback — fixed below) and
      //     print-pdf's `charRef.characterPromptCore ||` fallback, which has
      //     resolved to its default since law 1.3;
      //   · its own catch swallowed every failure and carried on. A check that
      //     cannot fail is not a check.
      // So nothing is validating the photo today, and deleting this does not
      // remove a safeguard — it removes the illusion of one. If photo
      // validation is wanted, it has to be built as a check that can FAIL.
      //
      // It also removes the 2027-01-14 gpt-4o-mini retirement from the
      // customer path, and one paid call per book.
      //
      // The "analyzing" stage goes with it: the tracker must not announce a
      // step that no longer happens. The run now opens on "writing", which
      // STEP 2 sets.

      // Declared here — before STEP 2 sets it and before generateAnyPage reads it
      let templateSkinToneSource = "child";
      let templateCharacterBible = null;
      // Declared here — before STEP 2 if-block so bannedNamesInPrompt can access it even when STEP 2 is skipped
      let templateInputs = {};
      // Law 4, declared out here for the same reason: STEP 2 sets it, the
      // writing loop gates on it, and generateAnyPage reads the cast out of the
      // stored story — including on a re-run where STEP 2 is skipped entirely
      // because the story already exists. Null means "law 4 does not apply to
      // this book", which is the case for every template book.
      let law4 = null;
      let law4SinglePlace = false;
      // The skeleton draw, declared out here for the same reason as law4: STEP 2
      // draws it, the prompt carries it, and it is stored with the story so the
      // NEXT book can exclude what this one was dealt. Null means no draw was
      // made for this book — a template book, or a re-run where STEP 2 is
      // skipped because the story already exists.
      let variety = null;
      // Law 3's final verdict, declared out here on purpose. A `throw` raised
      // inside the law-3 ladder would stop the book BEFORE the story is saved
      // at "STEP 2 done" — and a blocked story that cannot be read is a stop
      // nobody can learn from. The ladder therefore records the reason here,
      // the story and both plans get saved, and the stop happens after the
      // STEP 2 block, before STEP 3 spends anything.
      // (The original reason for this placement — STEP 2's catch used to
      // swallow throws into an English placeholder book — is gone: that
      // placeholder was deleted by owner ruling 2026-12-14 and the catch now
      // rethrows. The placement stays for the reason above.)
      let law3Blocked = null;
      // The art director's verdict, declared out here for exactly the same
      // reason and stopped at exactly the same line — owner ruling 2026-12-14:
      // "if the director falls: one retry, and if it falls again — stop before
      // the illustrations, no payment, and an alert to me."
      //
      // Until that ruling this stage DROPPED itself and the book carried on with
      // the writer's own imagePrompts. The reasoning written here was that the
      // director is an enhancement and not a law. The ruling overrides it, and
      // the reason it was wrong is on the record: on 2026-12-14 a missing import
      // made the director throw on every single book, its own catch swallowed
      // the throw, and the only trace was one warning line in a log nobody was
      // watching. A stage that is allowed to disappear quietly is a stage whose
      // absence nobody measures.
      let directorBlocked = null;
      console.log(`generate-full [${bookId}]: no photo-analysis step — the photo goes straight to images.edit (law 1.1) ${elapsed()}`);

      // ── STEP 2: Generate story text ───────────────────────────────────────────
      // `opts.dumpPromptsOnly ||` so a dry run works on ANY book, including one
      // that already has a story. Without it the dump would be reachable only on
      // a book that has never been generated — and the obvious way to get one is
      // to generate a book, which is the thing the dry run is meant to come
      // before. The dump returns before the model call either way, so an existing
      // story is read but never touched.
      if (opts.dumpPromptsOnly || !book.generatedBook?.pages?.length) {

        // Determine mode from the caller's options (default: custom — no existing behaviour changes)
        let mode             = opts.mode            || 'custom';
        const templateSlug   = opts.templateSlug    || null;
        templateInputs       = opts.templateInputs  || {};

        let storyPrompt;

        // ── template mode ──────────────────────────────────────────────────────
        if (mode === 'template' && templateSlug) {
          console.log(`generate-full [${bookId}]: STEP 2 mode=template slug=${templateSlug}`);
          const tmplResult = await buildTemplateStoryPrompt(
            templateSlug, templateInputs, bookLanguage
          );
          if (!tmplResult) {
            console.warn(`generate-full [${bookId}]: STEP 2 template not found — falling back to custom`);
            mode = 'custom';
          } else {
            storyPrompt            = tmplResult.prompt;
            templateSkinToneSource = tmplResult.skinToneSource;
            templateCharacterBible = tmplResult.characterBible;
          }
        }

        // ── custom mode (default, and fallback from template) ──────────────────
        if (mode !== 'template') {
          console.log(`generate-full [${bookId}]: STEP 2 mode=custom`);
          // Law 3 replaces the old hand-written writingRules block, which was
          // DELETED rather than overridden (owner ruling 2026-12-03). It did not
          // merely fail to ask for law 3 — it asked for the opposite, in three
          // lines: "כתוב מה הילד מרגיש וחושב" (requirement 2 bans emotion
          // labels), "שאלות, קריאות" (requirement 4 bans narrator exclamations),
          // and "35-70 words" per page (requirement 8 is 15-30 / 25-45 / 40-70
          // by age). An override stacked on top would have left the model
          // holding two contradictory instructions and picking one.
          //
          // History worth keeping from the deleted block, so the ground is not
          // re-walked: the tense rule (2026-09-22) cut present-tense verbs from
          // 46% to 8% and survives as requirement 5. A separate line aimed at
          // the "said happily" habit was measured and REJECTED — n=20 per arm,
          // ~1,200 sentences, z = -0.306, p = 0.76 — the emotion drop that
          // looked like its work was the tense rule all along. What finally
          // moved emotion labels to zero was not a better sentence but the
          // editor pass plus a blocking check.
          const writingRules = law3Rules(childAge, childGender, bookLanguage, childName);

          // ── Law 4, wizard only ────────────────────────────────────────────
          // The standard in force, by age. Both age bands are settled (owner
          // ruling 2026-12-15 closed the 2-4 experiment on arm א).
          law4 = law4Standard(childAge);
          // The customer's request beats the standard — but only when somebody
          // says so explicitly. shouldWarnAboutSinglePlace only WARNS, because
          // no check can tell "it starts at home" from "keep it all at home",
          // and a check that guesses wrong either invents a journey she did not
          // ask for or quietly waives a standard she did.
          law4SinglePlace = opts.singlePlaceRequested === true;
          const spHint = shouldWarnAboutSinglePlace(storyIdea);
          if (spHint && !law4SinglePlace) {
            console.warn(`generate-full [${bookId}]: ⚠️ law 4 — the story idea may be asking for ONE place (${spHint.join(", ")}), and the variety standard is STILL ON. Re-run with singlePlaceRequested:true to waive it. Not inferred on purpose.`);
          }
          console.log(`generate-full [${bookId}]: law 4 standard — ${law4.label}${law4SinglePlace ? " · מקום אחד לפי בקשת הלקוח" : ""}`);

          // ── The skeleton draw, wizard only ──────────────────────────────
          // Drawn here, before the prompt is built, because the prompt carries
          // it. The memory is read from the last few books so two books made in
          // one sitting do not open in the same place with the same friend.
          variety = drawVariety({ storyIdea, recent: await recentVarietyDraws() });
          const standing = Object.entries(variety.standDown || {});
          console.log(`generate-full [${bookId}]: הגרלת שלד — פתיחה=${variety.openingPlace || "ירדה"} · מכשול=${variety.obstacle} · תפנית=${variety.twist} · זווית כותרת=${variety.titleAngle} · דמות=${variety.metName || "ירדה"}`);
          for (const [field, why] of standing) {
            console.log(`generate-full [${bookId}]: הגרלת שלד — ${field} לא הוגרל: ${why}`);
          }

          storyPrompt = `You are a premium personalized children's book writer.\n\n${writingRules}\n\n${craftRules(childAge, childName, bookLanguage)}\n\nChild name: ${sanitizeBrandTerms(childName)}\nChild age: ${childAge}\nChild gender: ${childGender}\nStory direction: ${sanitizeBrandTerms(storyIdea)}\nIllustration style: ${safeStyle}\n${craftSampleBlock(childAge, bookLanguage)}\nReturn ONLY JSON:\n{\n  "title": "string",\n  "subtitle": "string",\n  "outfit": "string",\n  "coverMoment": "string",\n  "coverFromPage": 0,\n  "coverAngle": "string",\n${CRAFT_SCHEMA_SNIPPET}  "scenePlan": {\n    "places": [ { "id": "string", "name": "string", "look": "string" } ],\n    "cast":   [ { "id": "string", "nameInStory": "string", "look": "string", "role": "string" } ],\n    "plot":   { "goal": "string", "obstacle": "string", "twist": "string", "ending": "string" }\n  },\n  "pages": [\n    {\n      "text": "string",\n      "imagePrompt": "string",\n      "outfit": "string",\n      "hands": "string",\n      "place": "string",\n      "spot": "string",\n      "sceneChange": "string",\n      "situation": "string",\n      "deed": "string",\n      "characters": ["string"],\n      "wow": false,\n      "humour": false,\n      "warmth": false\n    }\n  ]\n}\n\nRules:\n- Exactly 12 story pages\n- The child must clearly be the hero\n- imagePrompt describes the SCENE ONLY — the action, the place, the props, the other characters, and the camera framing. It must NEVER describe the hero's appearance: not hair, not eyes, not skin, not face, not age, not build, not identifying marks, and never a claim such as "the same face as the previous page". Clothing is the one thing that is not part of identity — it comes from the story, not from the photograph — and it has its own fields, so keep it out of imagePrompt too. The hero's identity comes from the reference photograph at illustration time, not from your words — appearance words compete with the photograph and make the child drift into a different child. Refer to the hero only as "the young storybook hero" (for a boy) or "the young storybook heroine" (for a girl) — never "the child", "boy", or "girl", and never a real person or a photograph.\n- Each imagePrompt must be written FROM THAT PAGE'S OWN TEXT. Name the specific action happening in that page's sentences, the place it happens, every object and prop the text mentions, and every other character present (animals, friends, family) — named the way the cast list names them and NOT described again. Their looks are spliced into every page they appear on from the cast list, by the engine; a second description written here can only contradict the first one. If an imagePrompt could be swapped with another page's imagePrompt without anyone noticing, it is wrong — rewrite it.\n${HANDS_FIELD_RULE}\n${OUTFIT_FIELD_RULE}\n- "coverMoment" is EXTRA and is NOT one of the twelve pages. Do not spend a page on it and do not shorten the story for it: the "pages" array must still contain exactly 12 entries, and coverMoment re-uses a moment that already happens on one of them. (Measured 2026-12-03: without this sentence the model returned 11 pages three attempts running, having quietly given the twelfth to the cover.) It is ONE single representative moment from the story, for the cover illustration. Write the action, the place, the props, the other characters and what the hands are doing — and NOT the camera: the cover's camera is the "coverAngle" field below, and the engine writes it into the instruction for you. No clothing either (the book outfit is added for you). Include the hero EXACTLY ONCE. It must be one scene, in one place, at one instant. Never a summary of the whole story, never two or three scenes combined, never a montage, collage, inset panels or vignettes. Choose the single image that would make a child want to open the book — and choose a moment that happens in DAYLIGHT: the cover of this book is always a daylight picture, even if the moment you like best is at night.\n- "coverFromPage" is the NUMBER (0-11) of the page whose moment the cover re-uses. Say which one. The illustrator of that page is told it is the cover's moment and must draw a DIFFERENT picture of it, and that cannot be done without the number.\n- "coverAngle" is where the camera stands for the COVER. Write back exactly one of these, spelled exactly as it appears here: ${Object.keys(COVER_ANGLES).map(a => `"${a}"`).join(" | ")}. The cover is not the page drawn a second time. On the cover the figures look out of the picture at the child holding the book, the upper third of the frame is left calm and uncluttered for the title, and the camera is deliberately not the camera the page will get. Choose the angle that shows the hero's face largest and clearest — a child in a shop picks a book up by the face on the front.\n- Vary the camera across the twelve pages. Begin every imagePrompt with exactly one of these framings: "Wide establishing shot", "Full-body shot", "Medium shot", or "Close-up". Across the twelve pages use "Wide establishing shot" at least three times, "Full-body shot" at least three times, and "Close-up" no more than twice. Choose the framing that the page's own moment calls for — a quiet bedtime page, a running page, and a group page must not be framed alike.\n- No page numbers inside text\n- No brand names\n- Do not mention copyrighted characters or logos\n- Language: ${bookLanguage === "en" ? "Write the ENTIRE story in English only." : HEBREW_LANGUAGE_RULE} Keep every field the illustrator reads always in English for image generation — imagePrompt, coverMoment, and the "outfit" and "hands" fields at both book and page level — ENTIRELY in English, including the names of animals and secondary characters. Never put a Hebrew word inside them. Refer to a secondary character by a plain English description ("the little fox", "her grandmother"), not by its Hebrew name: Hebrew letters inside an image instruction invite the illustrator to draw lettering, which is forbidden. The one exception is "nameInStory" in the cast list, which must be the name EXACTLY as the story text writes it, in the story's own language — the engine uses it to check that nobody in the words is missing from the pictures, and it is never sent to the illustrator.\n${law4Rules({ childAge, childName, standard: law4, singlePlaceRequested: law4SinglePlace })}${varietyRules(variety, { childAge })}`;
        }

        // ── OpenAI call (identical for both modes) — up to 2 retries if <12 pages ──
        // Suffix appended to every story prompt to reinforce 12-page requirement
        const pageSuffix = `\n\n⚠️ MANDATORY: The "pages" array in your JSON response MUST contain EXACTLY 12 objects — no more, no fewer. Count them before you respond.`;

        // Dry run: write out the exact instruction the writer would receive and
        // stop, before any paid call. Costs nothing.
        //
        // The point is that it is the LIVE string — the same variable that is
        // about to be sent — not a reconstruction assembled for the report. A
        // reconstruction can agree with the code on the day it is written and
        // drift the week after, and then the owner has approved a prompt that
        // nothing sends. Read-only and opt-in: it cannot change a book.
        if (opts.dumpPromptsOnly) {
          const out = path.join(__dirname, "tools", "debug",
            `prompt-writer-${mode}-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`);
          fs.writeFileSync(out, storyPrompt + pageSuffix, "utf8");
          console.log(`generate-full [${bookId}]: DRY RUN — writer prompt written to ${out} (${(storyPrompt + pageSuffix).length} chars). No model was called.`);
          return;
        }

        // When the model omits a title or subtitle these defaults are what the
        // customer reads on the cover, so in a Hebrew book they must be Hebrew.
        // They were English for every book, which put English on the cover of
        // roughly a quarter of the Hebrew books ever generated.
        const defaultTitle    = isHebrewBook ? `ההרפתקה הקסומה של ${childName}` : `The Magical Adventure of ${childName}`;
        const defaultSubtitle = isHebrewBook ? "סיפור שבו את/ה הגיבור/ה" : "A story where you are the hero";

        const parseStoryResponse = (raw) => {
          const data = safeJsonParse(raw, {});
          const bookOutfit = sanitizeBrandTerms(String(data.outfit || "").trim());
          return {
            title:    sanitizeBrandTerms(data.title    || defaultTitle),
            subtitle: sanitizeBrandTerms(data.subtitle || defaultSubtitle),
            // Owner ruling 2026-12-03: the outfit is stored in the book, not
            // only inside each imagePrompt, so a single page regenerated weeks
            // later dresses the hero in the same clothes as its neighbours.
            outfit:      bookOutfit,
            // The cover is one moment, not the whole story. Passed through the
            // law 1.3 filter like any other image instruction.
            coverMoment: sanitizeImagePrompt(String(data.coverMoment || "").trim(), "cover moment"),
            // The cover's composition — which page's moment it re-uses, and where
            // the camera stands. Owner item 3, 2026-12-13. Declared here by the
            // writer and not by the art director for one reason of ordering: the
            // cover is drawn a few lines below, before the director exists.
            // Measured in measureLaw4 (section 6c) BEFORE that, so an undeclared
            // cover costs a retry and not an illustration.
            ...parseCoverPlan(data),
            // Law 4's declarations. Kept for every book, including template
            // books, where it simply comes back empty — storing an empty plan
            // is cheaper than a field that sometimes does not exist. Note what
            // is NOT done here: the cast "look" is not passed through
            // sanitizeImagePrompt, because it is a secondary character's
            // appearance on purpose and the law 1.3 filter is what would delete
            // it. It is protected with sentinels at the point of use instead.
            scenePlan: parseScenePlan(data),
            // The standard this book was WRITTEN under, stored with it. A
            // re-run weeks later has to splice the same cast looks into the
            // same pages, and inferring that from the age re-decides it rather
            // than recovering it — the age standard could have changed, or the
            // run could have been given a variant. Null on a template book,
            // where law 4 does not apply at all. The resume branch reads this
            // first and only falls back to inference for books stored before
            // the field existed.
            law4: law4 || null,
            law4SinglePlace,
            // The skeleton draw, stored FLAT (openingPlace, obstacle, twist,
            // titleAngle, metName at the top level) because that is the shape
            // recentVarietyDraws() reads back with `generated_book->varietyDraw`
            // to build the next book's memory. The writer's echo rides along in
            // a sub-key, where it cannot be mistaken for the draw itself: the
            // memory must exclude what we DEALT, not what the model says it did.
            // Null on a template book — no draw was made, and an empty object
            // would read like a draw of nothing.
            varietyDraw: variety ? { ...variety, echo: parseVarietyEcho(data) } : null,
            // The craft declarations (stage 1 of the fiction fix). Same posture
            // as the variety echo: only the declared fields, types coerced,
            // nothing else rides along. Null when the model declared nothing —
            // which measureCraft treats as its first certain failure, because
            // an undeclared craft is an unmeasurable one.
            craft: parseCraftEcho(data),
            pages:    Array.isArray(data.pages)
              ? data.pages.slice(0, 12).map((p, i) => {
                  // The outfit and the hands arrive as their own fields and are
                  // spliced in here, so every illustration instruction carries
                  // both whatever the model did with its prose. A page outfit is
                  // the scene exception (pyjamas, a raincoat); empty means the
                  // book outfit. An empty "hands" defaults to the required
                  // phrase rather than leaving the hands unassigned.
                  const pageOutfit = sanitizeBrandTerms(String(p.outfit || "").trim()) || bookOutfit;
                  // Through the law 1.3 filter like any other image text: "chubby
                  // hands" is a build description, and this field reaches the
                  // illustrator verbatim.
                  const hands      = sanitizeImagePrompt(String(p.hands || "").trim(), `story page ${i} hands`) || "empty and relaxed";
                  const scene      = sanitizeImagePrompt(String(p.imagePrompt || "").trim(), `story page ${i}`);
                  return {
                    text:        sanitizeBrandTerms(String(p.text || "").trim()),
                    imagePrompt: composeImagePrompt(scene, pageOutfit, hands),
                    outfit:      pageOutfit,
                    hands,
                    // Law 4's per-page declarations. Structural fields only —
                    // nothing here is sent to the illustrator as prose.
                    ...parsePagePlan(p),
                  };
                })
              : []
          };
        };

        // Language gate. Unlike the framing gate this one BLOCKS: English inside
        // a Hebrew story is visible to the customer on the page, so a retry is
        // worth its two seconds. Deterministic and free — no extra image calls.
        const checkStoryLanguage = (candidate) => {
          if (!isHebrewBook) return [];
          const allowed = String(childName).split(/\s+/);
          const found = [];
          const scan = (where, t) => findLatinIntrusions(t, allowed).forEach(w => found.push(`${where}:"${w}"`));
          scan("title", candidate.title);
          scan("subtitle", candidate.subtitle);
          candidate.pages.forEach((p, i) => scan(`page${i}`, p.text));
          return found;
        };

        // The mirror image of the gate above, and just as blocking. Everything
        // the illustrator reads is English — imagePrompt, outfit, hands,
        // coverMoment — and Hebrew letters inside an image instruction invite
        // the model to draw lettering, which is forbidden on every page.
        // Measured 2026-12-03 on this book: asked for the outfit as its own
        // field, the model wrote "סוודר צהוב חרדל" to match the story's
        // language, and the composed instruction carried Hebrew onto all 12
        // pages. The prompt now says English twice; this gate is what makes it
        // true rather than requested.
        const HEBREW_CHARS = /[\u0590-\u05FF]/;
        const checkImageFieldsEnglish = (candidate) => {
          const found = [];
          if (HEBREW_CHARS.test(candidate.outfit || ""))      found.push(`outfit:"${candidate.outfit}"`);
          if (HEBREW_CHARS.test(candidate.coverMoment || "")) found.push("coverMoment");
          candidate.pages.forEach((p, i) => {
            if (HEBREW_CHARS.test(p.imagePrompt || "")) found.push(`page${i}.imagePrompt`);
            if (HEBREW_CHARS.test(p.outfit || ""))      found.push(`page${i}.outfit`);
            if (HEBREW_CHARS.test(p.hands || ""))       found.push(`page${i}.hands`);
          });
          return found;
        };

        try {
          let generatedBook = null;
          const MAX_STORY_ATTEMPTS = 3;
          // Best candidate seen so far, so a retry can only ever improve what
          // ships: a short book outranks any language slip, and among equals the
          // one with fewer Latin words wins.
          let best = null, bestScore = Infinity;
          // Kept for the record the owner approved on 2026-12-07: how many
          // writing attempts this book actually cost. The loop variable dies
          // with the loop, and "3 attempts" and "1 attempt" are a different
          // book quality-wise even when both end in PASS.
          let storyAttempts = 0;
          // Craft-gate state (stage 1 of the fiction fix). The owner's budget,
          // verbatim: "חוסם = כתיבה חוזרת אחת עם המשוב, ואם גם היא נכשלת —
          // עצירה רועשת." So: the FIRST craft failure buys exactly one rewrite
          // whose prompt carries the gate's own feedback; the second buys a
          // loud blocked_by_quality_gate stop with the story saved and zero
          // image spend. Craft is deliberately NOT in `score` and never ships
          // as "best of three" — a craft-failing story never ships at all.
          let craftRewriteUsed  = false;
          let craftBlocked      = null;
          let craftBlockedCandidate = null;
          let craftFeedbackBlock = "";
          let lastCraftM        = null;
          // The rewrite is guaranteed even when craft first fails on the last
          // scheduled attempt (because earlier attempts died on other gates):
          // the loop may grow by ONE attempt, once ever. Any other growth path
          // would re-open the sixteen-minute story step this budget exists to
          // prevent.
          let maxAttempts = MAX_STORY_ATTEMPTS;
          for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            storyAttempts = attempt;
            console.log(`generate-full [${bookId}]: STEP 2 attempt ${attempt}/${MAX_STORY_ATTEMPTS}`);
            setGenStage(bookId, "writing", attempt > 1 ? `attempt ${attempt}` : "");
            const completion = await callWriter(WRITER_MODEL, storyPrompt + pageSuffix + craftFeedbackBlock, `story a${attempt}`, bookId);
            const raw = completion.choices?.[0]?.message?.content || "{}";
            const candidate = parseStoryResponse(raw);
            const intrusions = checkStoryLanguage(candidate);
            const hebrewInImages = checkImageFieldsEnglish(candidate);
            // Law 3's own blocking verdict, folded into the SAME attempt budget
            // that already existed. It is not a second loop: the writer is a
            // reasoning model at 140-330s a call, so three law-3 retries on top
            // of three language retries would be a sixteen-minute story step.
            // Hebrew only — every checker in law3.js reads Hebrew.
            const law3 = isHebrewBook && candidate.pages.length
              ? measureLaw3(candidate, childName, childGender, childAge) : null;
            const law3Fails = law3 ? law3.failures.length : 0;

            // Law 4's blocking half, folded into the SAME attempt budget for
            // the same reason law 3 was: the writer is a reasoning model at
            // 140-330 s a call, and a third independent retry loop would make
            // the story step a quarter of an hour. Wizard only — `law4` is null
            // for a template book, and then nothing here runs. Language-blind
            // on purpose: unlike law 3, every field law 4 counts is structural
            // (ids, flags, enums) and the one prose check it does is an exact
            // search for a name the writer itself declared, so it works in
            // Hebrew and English alike.
            const law4Result = law4 && candidate.pages.length
              ? measureLaw4(candidate, { childAge, childName, standard: law4, singlePlaceRequested: law4SinglePlace })
              : null;
            const law4Fails = law4Result ? law4Result.failures.length : 0;

            // The craft gate — stage 1 of the fiction fix, folded into the SAME
            // attempt budget for the reasoning-model reason laws 3 and 4 were.
            // Measured only on a structurally sound candidate: counting engine
            // pages on a 7-page fragment blames the craft for the structure,
            // and a craft "failure" earned that way would burn the one rewrite
            // the owner allows on a book that was retrying anyway. Wizard
            // custom only (`law4` is null on a template book — a template
            // carries no parent idea to be the engine) and Hebrew only — every
            // binder and sample in craft.js reads Hebrew, like law 3.
            const structurallyClean = candidate.pages.length === 12 && intrusions.length === 0 && hebrewInImages.length === 0;
            const craftM = structurallyClean && isHebrewBook && law4
              ? measureCraft(candidate, { childAge, childName, storyIdea }) : null;
            if (craftM) lastCraftM = craftM;
            const craftFails = craftM ? craftM.failures.length : 0;

            const score = (12 - Math.min(candidate.pages.length, 12)) * 100 + intrusions.length + hebrewInImages.length + law3Fails + law4Fails;
            if (score < bestScore) { bestScore = score; best = candidate; }

            if (structurallyClean && law3Fails === 0 && law4Fails === 0 && craftFails === 0) {
              generatedBook = candidate;
              console.log(`generate-full [${bookId}]: STEP 2 — got 12 pages, Hebrew clean, image fields English, law 3 clean${law4Result ? ", law 4 clean" : ""}${craftM ? ", craft clean" : ""}, on attempt ${attempt}`);
              if (craftM) console.log(formatCraftMeasurement(craftM, `[${bookId}] attempt ${attempt}`));
              break;
            }
            if (craftFails) {
              console.warn(`generate-full [${bookId}]: ⚠️ STEP 2 attempt ${attempt} — GATE craft: ${craftFails} failure(s) — ${craftM.failures.join("; ")}`);
              console.log(formatCraftMeasurement(craftM, `[${bookId}] attempt ${attempt}`));
              if (!craftRewriteUsed) {
                craftRewriteUsed = true;
                craftFeedbackBlock = craftFeedback(craftM);
                if (attempt === maxAttempts) maxAttempts = Math.min(maxAttempts + 1, MAX_STORY_ATTEMPTS + 1);
                console.warn(`generate-full [${bookId}]: craft — the one rewrite, with the gate's feedback in the prompt`);
              } else {
                craftBlocked = craftM.failures.join("; ");
                craftBlockedCandidate = candidate;
                break;
              }
            }
            if (law4Fails) {
              console.warn(`generate-full [${bookId}]: ⚠️ STEP 2 attempt ${attempt} — GATE law 4: ${law4Fails} failure(s) — ${law4Result.failures.join("; ")}`);
            }
            if (law3Fails) {
              console.warn(`generate-full [${bookId}]: ⚠️ STEP 2 attempt ${attempt} — GATE law 3: ${law3Fails} failure(s) — ${law3.failures.join("; ")}`);
            }
            if (candidate.pages.length !== 12) {
              console.warn(`generate-full [${bookId}]: ⚠️ STEP 2 attempt ${attempt} — got ${candidate.pages.length}/12 pages, retrying...`);
            }
            if (intrusions.length) {
              console.warn(`generate-full [${bookId}]: ⚠️ STEP 2 attempt ${attempt} — GATE language: ${intrusions.length} Latin word(s) in Hebrew story — ${intrusions.join(", ")} — retrying...`);
            }
            if (hebrewInImages.length) {
              console.warn(`generate-full [${bookId}]: ⚠️ STEP 2 attempt ${attempt} — GATE image fields: Hebrew in ${hebrewInImages.length} English-only field(s) — ${hebrewInImages.join(", ")} — retrying...`);
            }
          }

          if (!generatedBook && !craftBlocked) {
            generatedBook = best;
            const left = checkStoryLanguage(generatedBook);
            const heb  = checkImageFieldsEnglish(generatedBook);
            const l4 = law4 ? measureLaw4(generatedBook, { childAge, childName, standard: law4, singlePlaceRequested: law4SinglePlace }) : null;
            console.error(`generate-full [${bookId}]: ❌ STEP 2 FINAL FAILURE after ${storyAttempts} attempts — shipping the best of them: ${generatedBook.pages.length}/12 pages, ${left.length} Latin word(s)${left.length ? ` — ${left.join(", ")}` : ""}, ${heb.length} Hebrew-in-image-field${heb.length ? ` — ${heb.join(", ")}` : ""}${l4 ? `, law 4 ${l4.blocking ? "PASS" : `FAIL — ${l4.failures.join("; ")}`}` : ""}`);
            // Craft's verdict on what is about to ship. "Best of the attempts"
            // exists for the OTHER gates — a craft-failing story never ships
            // (owner mandate 2026-12-20), because shipping it is the exact
            // disease this layer was built against: a book that passed every
            // prohibition and tells nothing. Measured fresh on the shipping
            // candidate, which is not necessarily the one measured last.
            if (isHebrewBook && law4 && generatedBook?.pages?.length === 12 && left.length === 0 && heb.length === 0) {
              const finalCraft = measureCraft(generatedBook, { childAge, childName, storyIdea });
              if (finalCraft.failures.length) {
                craftBlocked = finalCraft.failures.join("; ");
                craftBlockedCandidate = generatedBook;
                lastCraftM = finalCraft;
              }
            }
          }

          // The craft stop. Placed BEFORE the early cover on purpose: the law-3
          // ladder's block costs the one early-cover illustration (~$0.055);
          // this one costs nothing at all — the story is measured inside STEP 2,
          // before any image exists. The story and its measurement are saved
          // first so the failing text can be read and judged; the throw carries
          // qualityGate so the outer catch records blocked_by_quality_gate and
          // the resume guard refuses to illustrate the refused story.
          if (craftBlocked) {
            await setGenerationStatus(bookId, craftBlockedCandidate, {
              craftRecord: {
                failures: lastCraftM?.failures || [],
                notes:    lastCraftM?.notes    || [],
                details:  lastCraftM?.details  || {},
                rewriteUsed: craftRewriteUsed,
                storyAttempts,
              },
            });
            const e = new Error(`craft BLOCKING failure after the one rewrite — ${craftBlocked}`);
            e.qualityGate = "craft";
            throw e;
          }

          // The passing measurement rides with the book — the same record the
          // owner reads for law 3 (preEditVerdict etc.), extended to the craft
          // layer: which engine was declared, where the moment sits, what the
          // counts were. Null when the gate did not run (template / English).
          if (generatedBook && lastCraftM) {
            generatedBook.craftRecord = {
              failures: lastCraftM.failures,
              notes:    lastCraftM.notes,
              details:  lastCraftM.details,
              rewriteUsed: craftRewriteUsed,
              storyAttempts,
            };
          }

          // ── The cover starts HERE, while the editor works ──────────────────
          // Owner ruling 2026-12-10: "הכריכה מתחילה ברגע שהסיפור עבר את שער
          // המבנה, בזמן שהעורך עובד."
          //
          // Why it is safe, stated as a dependency and not as a hope: the whole
          // editing stage below can change exactly three fields, because
          // mergeEditedPages() in law3.js consumes exactly three —
          // `title`, `subtitle` and `pages[i].text`. The cover prompt reads
          // neither of those. It reads `coverMoment` and `outfit`, which since
          // 2026-12-10 are not even SENT to the editor or to the repair round —
          // a field the model never sees is one it cannot echo wrong, which is
          // a stronger guarantee than the old "we discard what it returns".
          // And the cover carries no text of its own — the title is typeset over the
          // image by the viewer and the print module, never drawn into it — so
          // a word changed on page 4 cannot invalidate it.
          //
          // The honest exposure: the law 3 ladder can still BLOCK this book
          // after the editor (see `law3Blocked`), and then this cover is a
          // ~$0.05 illustration of a book that will never ship. It is placed
          // after the structure gate for exactly that reason — a book with 7
          // pages, or Hebrew in its image fields, or a law 4 failure, never
          // reaches this line.
          //
          // Two runs deliberately do NOT start it: `stopBeforeImages`, whose
          // entire claim is "nothing was charged", and `dumpPromptsOnly`, which
          // never gets here at all. A gate that spends $0.05 while announcing
          // that it spent nothing is a lie in the log.
          if (!opts.stopBeforeImages && generatedBook?.pages?.length && croppedPhoto) {
            const coverStory  = generatedBook;
            const coverPrompt = buildCoverScenePrompt(buildStyleLock(illustrationStyle), coverStory);
            earlyCoverPrompt  = coverPrompt;
            console.log(`generate-full [${bookId}]: cover STARTED EARLY ${elapsed()} — in parallel with the editing stage. coverMoment=${coverStory.coverMoment ? `"${String(coverStory.coverMoment).slice(0, 70)}..."` : "(none — generic cover scene)"} · fromPage=${Number.isInteger(coverStory.coverFromPage) ? coverStory.coverFromPage : "—"} · angle=${coverStory.coverAngle ? `"${coverStory.coverAngle}"` : "—"} · composition ${coverCompositionSentence(coverStory) ? "SPLICED" : "MISSING — the cover has no declared camera"}`);
            // Resolves to null on any failure and never rejects: an unawaited
            // rejection here would take the whole process down over an
            // illustration that STEP 3+4a is perfectly capable of redrawing.
            earlyCover = (async () => {
              try {
                const refRes = await fetch(croppedPhoto);
                if (!refRes.ok) throw new Error(`reference photo HTTP ${refRes.status}`);
                const refBuf = Buffer.from(await refRes.arrayBuffer());
                if (!refBuf.length) throw new Error("reference photo downloaded as 0 bytes");
                const resp = await Promise.race([
                  generatePageImageV2(refBuf, coverPrompt),
                  new Promise((_, reject) => setTimeout(() => reject(new Error("early cover timed out after 180s")), 180000)),
                ]);
                return await normalizeImageToBase64(resp?.data?.[0], `${bookId} early-cover`);
              } catch (err) {
                console.warn(`generate-full [${bookId}]: the early cover failed — ${err.message}. STEP 3+4a will draw the cover in the ordinary way; nothing is lost but the head start.`);
                return null;
              }
            })();
          }

          // ── STEP 2b: editor pass, then the targeted replacement stage ──────
          // Law 3 "האכיפה": a mandatory second reading as a children's-book
          // copy editor, which fixes the prose without touching the plot. Then
          // the narrow replacement stage, driven by what the checker actually
          // found. Measured 2026-12-03 over three ages: the editor alone, given
          // requirement 10 in full, removed ONE hard word per book (5→4, 4→3,
          // 6→5) while changing 39-94 other words. An instruction without
          // enforcement does not move. With the replacement stage the same two
          // books went 4→0 and 1→0 in a single round.
          //
          // Hebrew only, by owner ruling: law 3 is ASKED FOR in every language
          // (it is in the prompt above) but every checker in law3.js reads
          // Hebrew, so an English book would get the replacement stage fed by a
          // checker that cannot see its words. Silently running it would be
          // worse than not running it.
          if (isHebrewBook && generatedBook.pages.length) {
            setGenStage(bookId, "editing");
            try {
              const preEdit = generatedBook;
              // The editor is handed the checker's findings from BEFORE she
              // reads — owner ruling 2026-12-10 — so "don't touch a page that
              // has no problem" stops being an instruction she has to guess at
              // and becomes a list of page numbers. Free: measureLaw3 is pure
              // Hebrew string work, no model call.
              const beforeEdit = measureLaw3(generatedBook, childName, childGender, childAge);
              const edited = await callWriterJson(
                EDITOR_MODEL,
                buildEditorPrompt({ story: generatedBook, childName, childAge, childGender, bookLanguage, measurement: beforeEdit }),
                "editor", bookId);
              // The editor now returns only the pages it changed (owner ruling
              // 2026-12-10), so "12 pages back" is no longer the test of a good
              // reply — zero pages back is a legitimate and WELCOME answer: it
              // means the story needed nothing. What is measured instead is how
              // FEW pages it touched, because the minimal-change instruction is
              // only a claim until the count is printed.
              const em = mergeEditedPages(generatedBook, edited);
              if (em.refused.length) {
                console.warn(`generate-full [${bookId}]: ⚠️ STEP 2b editor — ${em.refused.length} returned page(s) REFUSED and not merged: ${em.refused.join(" | ")}`);
              }
              generatedBook = em.story;
              const d = diffWords(preEdit, generatedBook, childAge);
              console.log(`generate-full [${bookId}]: STEP 2b editor — ${em.applied.length}/${preEdit.pages.length} page(s) changed${em.applied.length ? ` [${em.applied.join(", ")}]` : ""}${em.titleChanged ? ", title changed" : ""}${em.subtitleChanged ? ", subtitle changed" : ""}; ${d.removed.length} word(s) gone, ${d.added.length} new; hard words ${d.hardBefore.length} → ${d.hardAfter.length}`);

              // Up to 2 rounds, and SKIPPED ENTIRELY when there is nothing to
              // fix — owner ruling 2026-12-03, for the time it saves. "Nothing
              // to fix" means no hard word AND no ambiguous word AND no
              // suspected sound word: skipping on hard-words-alone would leave
              // requirement 13 with no enforcement at all, since a sound word
              // never counts as hard.
              for (let round = 1; round <= 2; round++) {
                const al = measureAgeLanguage(generatedBook.pages, childAge);
                const sounds = findSoundWords(generatedBook.pages, childName);
                // al.tooLong counts as something to fix, and it counts in BOTH
                // rounds like a hard word rather than only in round 1 — owner
                // ruling 2026-12-07: "לפני עצירה בקול, סבב התיקון הממוקד יפצל
                // גם משפטים ארוכים מדי. רק אם זה לא עוזר — עצירה."
                // It belongs here because an over-long sentence is a BLOCKING
                // failure (law3Failures: "N משפטים ארוכים מ-X מילים"), and it
                // was the one blocking failure the targeted round was never
                // asked to repair: the book went straight to the ladder and
                // then to a loud stop, while the cheap fix — a full stop in the
                // middle of one sentence — was never requested.
                const nothingToFix = !al.hard.length && !al.tooLong.length
                  && !(round === 1 && (al.hardAmbiguous.length || sounds.length));
                if (nothingToFix) {
                  if (round === 1) console.log(`generate-full [${bookId}]: STEP 2b replacement stage skipped — nothing to fix (0 hard, 0 ambiguous, 0 sound, 0 long)`);
                  break;
                }
                const asked = [
                  ...[...al.hard, ...al.hardAmbiguous, ...sounds].map(h => `p${h.i}:${h.w}`),
                  ...al.tooLong.map(x => `p${x.i}:long(${x.w}w)`),
                ];
                console.log(`generate-full [${bookId}]: STEP 2b replacement round ${round} — ${al.hard.length} hard, ${al.hardAmbiguous.length} ambiguous, ${sounds.length} sound, ${al.tooLong.length} long (max ${al.limits.max}w) — ${asked.join(", ")}`);
                setGenStage(bookId, "editing", `round ${round}`);
                const before = generatedBook;
                // The indexes this round is allowed to change. Computed here,
                // from the same four findings the prompt is built from, and
                // handed to the merge — so "it may only touch the pages it was
                // asked about" is enforced by the engine and is not a rule the
                // model is trusted to keep.
                const askedPageIndexes = pageIndexes({ hard: al.hard, ambiguous: al.hardAmbiguous, sounds, tooLong: al.tooLong });
                const fixed = await callWriterJson(
                  EDITOR_MODEL,
                  buildFixWordsPrompt({ story: generatedBook, hard: al.hard, ambiguous: al.hardAmbiguous, sounds, tooLong: al.tooLong, childAge, bookLanguage }),
                  `fix${round}`, bookId);
                // The old guard required `fixed.pages.length` to equal the
                // whole book's page count, because the whole book used to be
                // sent and returned. The round now sends only the pages with a
                // finding on them and gets only those back, so the question is
                // no longer "how many pages" but "which ones" — answered by
                // mergeRepairedPages against askedPageIndexes.
                const merge = mergeRepairedPages(generatedBook, fixed, askedPageIndexes);
                if (merge.refused.length) {
                  console.warn(`generate-full [${bookId}]: ⚠️ STEP 2b replacement round ${round} — ${merge.refused.length} returned page(s) REFUSED and not merged: ${merge.refused.join(" | ")}`);
                }
                if (!merge.applied.length) {
                  console.warn(`generate-full [${bookId}]: ⚠️ STEP 2b replacement round ${round} asked about page(s) ${askedPageIndexes.join(", ")} and got nothing usable back — round discarded`);
                  break;
                }
                generatedBook = merge.story;
                const d = diffWords(before, generatedBook, childAge);
                const after = measureAgeLanguage(generatedBook.pages, childAge);
                console.log(`generate-full [${bookId}]: STEP 2b replacement round ${round} done — asked ${askedPageIndexes.length} page(s) [${askedPageIndexes.join(", ")}], changed ${merge.applied.length} [${merge.applied.join(", ")}]${merge.missing.length ? `, no answer for [${merge.missing.join(", ")}]` : ""} — gone: ${d.removed.join(", ") || "—"} | new: ${d.added.join(", ") || "—"} | hard left ${after.hard.length}, long left ${after.tooLong.length}`);

                // (d) Owner ruling 2026-12-10: "דילוג על סבב שהחזיר טקסט זהה
                // בית־בבית." A round that returned the text it was given
                // taught us one thing — this model, on this text, with this
                // instruction, has nothing to add — and round 2 is the same
                // model, the same text and the same instruction. Measured on
                // book fb75a10a: fix1 67s and fix2 71s, both byte-identical,
                // both reporting "gone: — | new: —", then editor2 160s, and
                // the ladder ended up shipping the pre-edit text anyway. 138
                // seconds of a mother's wait for a text that did not move one
                // character. The comparison is on the page texts only, since
                // those are the only thing the round may change.
                const textOf = s => (s.pages || []).map(p => p.text || "").join("\u0000");
                if (textOf(before) === textOf(generatedBook)) {
                  console.warn(`generate-full [${bookId}]: STEP 2b replacement round ${round} returned text IDENTICAL to what it was given — the remaining round(s) are skipped. The same model with the same instruction on the same text has nothing further to change; the ladder decides from here.`);
                  break;
                }
                if (after.hard.length) {
                  // By name, per the owner ruling — a surviving word is never
                  // reported as a count.
                  console.warn(`generate-full [${bookId}]: ⚠️ STEP 2b hard words SURVIVED round ${round}: ${after.hard.map(h => `page ${h.i} "${h.w}" (${h.level})`).join(" | ")}`);
                }
                // Same discipline for sentences: quoted, not counted. A count
                // cannot be judged, and the quote is what shows whether the
                // split failed or the split made a new long half.
                if (after.tooLong.length) {
                  console.warn(`generate-full [${bookId}]: ⚠️ STEP 2b long sentences SURVIVED round ${round}: ${after.tooLong.map(x => `page ${x.i} (${x.w}w) "${String(x.s).trim()}"`).join(" | ")}`);
                }
              }

              // ── The post-editor ladder — owner ruling 2026-12-07 ────────────
              // Until today this gate PRINTED its verdict and shipped the book
              // either way: "ספר לא יוצא ללקוח אם הוא נכשל בחוק 3 בלי שאף אחד
              // יודע". Three rungs, cheapest first:
              //   1. one extra editor round (≈1 writer call, ~40-90 s);
              //   2. fall back to the pre-edit text — FREE, already in memory —
              //      but only if that text itself passes;
              //   3. neither passes → loud failure, no illustrations paid for.
              // Rung 1 adopts its result ONLY if it passes. Two failing texts
              // are not ranked by failure count: a count is not a quality, and
              // picking "the less bad" is how a failing book ships.
              const verdictOf = m => m.blocking ? "PASS" : `FAIL — ${m.failures.join("; ")}`;
              const preEditLaw3 = measureLaw3(preEdit, childName, childGender, childAge);
              let finalLaw3 = measureLaw3(generatedBook, childName, childGender, childAge);
              let ladder = "edited text passed";
              console.log(`generate-full [${bookId}]: GATE law 3 after editing — ${verdictOf(finalLaw3)}`);

              if (!finalLaw3.blocking) {
                console.warn(`generate-full [${bookId}]: ⚠️ law 3 ladder rung 1 — one extra editor round`);
                setGenStage(bookId, "editing", "law 3 extra round");
                // Rung 1 gets `finalLaw3` — the measurement of the text it is
                // about to read, i.e. the failures that are still there after
                // the first editor pass. This is the rung where the findings
                // list matters most: the round exists to fix named failures,
                // and without them it re-reads the whole book looking for them.
                const again = await callWriterJson(
                  EDITOR_MODEL,
                  buildEditorPrompt({ story: generatedBook, childName, childAge, childGender, bookLanguage, measurement: finalLaw3 }),
                  "editor2", bookId);
                const rm = mergeEditedPages(generatedBook, again);
                if (rm.refused.length) {
                  console.warn(`generate-full [${bookId}]: ⚠️ law 3 ladder rung 1 — ${rm.refused.length} returned page(s) REFUSED: ${rm.refused.join(" | ")}`);
                }
                if (!rm.applied.length && !rm.titleChanged && !rm.subtitleChanged) {
                  // A rung that changed nothing cannot have fixed anything. Said
                  // out loud rather than re-measured for form's sake.
                  console.warn(`generate-full [${bookId}]: ⚠️ law 3 ladder rung 1 changed NOTHING — the extra round is discarded`);
                } else {
                  const retryLaw3 = measureLaw3(rm.story, childName, childGender, childAge);
                  console.log(`generate-full [${bookId}]: law 3 after the extra round — ${rm.applied.length} page(s) changed${rm.applied.length ? ` [${rm.applied.join(", ")}]` : ""} — ${verdictOf(retryLaw3)}`);
                  if (retryLaw3.blocking) {
                    generatedBook = rm.story; finalLaw3 = retryLaw3; ladder = "extra editor round";
                  }
                }
              }

              if (!finalLaw3.blocking && preEditLaw3.blocking) {
                console.warn(`generate-full [${bookId}]: ⚠️ law 3 ladder rung 2 — reverting to the PRE-EDIT text, which passes. The editor's polish is lost; a failing book is worse.`);
                generatedBook = preEdit; finalLaw3 = preEditLaw3; ladder = "reverted to the pre-edit text";
              }

              // The label must say what actually happened. It is initialised to
              // "edited text passed" and only the two rungs overwrite it, so a
              // book that failed every rung was recorded as if the edited text
              // had passed. Caught on book 5906df1a, whose saved record read
              // "edited text passed" beside postEditVerdict FAIL — a record that
              // contradicts itself is worse than no record.
              if (!finalLaw3.blocking) ladder = "no rung passed — the book is blocked";

              // The three lines she approved saving, inside generated_book's
              // JSONB — no column, no migration (the same reasoning as
              // setGenerationStatus). They exist only for books written from
              // now on; an older book has no record and must not be read as
              // "passed".
              generatedBook = {
                ...generatedBook,
                law3Record: {
                  storyAttempts,
                  preEditVerdict:  verdictOf(preEditLaw3),
                  postEditVerdict: verdictOf(finalLaw3),
                  ladder,
                  at: new Date().toISOString(),
                },
              };
              console.log(`generate-full [${bookId}]: law 3 record — attempts=${storyAttempts} · pre-edit ${verdictOf(preEditLaw3)} · shipped ${verdictOf(finalLaw3)} · ${ladder}`);
              console.log(formatMeasurement(finalLaw3, `book ${bookId}`));

              // Law 4 re-measured after the editor, and reported rather than
              // enforced. The editor only rewrites prose, and mergeEditedPages
              // spreads the original page, so every structural field law 4
              // counts survives untouched — but it CAN rename a character
              // inside the text, and then the "named in the words, missing from
              // the pictures" check has a different answer than it had before.
              // Worth seeing. Not worth re-running a whole story for.
              if (law4) {
                const afterEdit = measureLaw4(generatedBook, { childAge, childName, standard: law4, singlePlaceRequested: law4SinglePlace });
                console.log(`generate-full [${bookId}]: law 4 after editing — ${afterEdit.blocking ? "PASS" : `still ${afterEdit.failures.length} failure(s): ${afterEdit.failures.join("; ")}`} (report only at this stage)`);
              }
            } catch (editErr) {
              // Owner ruling 2026-12-14: "מותר להמשיך עם הסיפור הלא ערוך רק אם
              // הוא עבר את חוק 3 לפני העריכה. אחרת — עצירה. ובכל מקרה נרשם
              // בכלי המעקב."
              //
              // The first half is enforced two blocks below, not here: rung 3
              // sits OUTSIDE this catch and measures whatever story is about to
              // ship — on this path, the unedited one — and sets law3Blocked if
              // it fails, which stops the book before a single illustration.
              // So "continue only if the unedited story passes law 3" is the
              // structure, not a promise. What this catch itself does is keep
              // the unedited story AND write the record: law3Record.ladder says
              // "editing threw" (written at rung 3), and editorFailed below
              // survives into generated_book so the monitoring tool shows the
              // book shipped unpolished even when law 3 then passes.
              console.error(`generate-full [${bookId}]: ⚠️ STEP 2b editing FAILED — ${editErr.message} — the unedited story continues ONLY if it passes law 3 at rung 3 below`);
              generatedBook = { ...generatedBook, editorFailed: { reason: editErr.message, at: new Date().toISOString() } };
            }

            // Rung 3, and the reason it sits OUTSIDE the catch above: that catch
            // exists to ship an unedited story rather than lose a book, so a
            // throw inside it would be swallowed and the gate would go quiet
            // again. This is the last word on the text — it measures what is
            // actually about to be illustrated, whatever path got us here,
            // including the path where the editor call itself threw.
            //
            // "Loud" is already built: the outer catch records
            // generationStatus=failed, alerts the owner and returns before
            // STEP 3, so not one illustration is paid for.
            const shipping = measureLaw3(generatedBook, childName, childGender, childAge);
            if (!generatedBook.law3Record) {
              generatedBook = {
                ...generatedBook,
                law3Record: {
                  storyAttempts,
                  preEditVerdict:  "not measured — the editing step threw before the ladder",
                  postEditVerdict: shipping.blocking ? "PASS" : `FAIL — ${shipping.failures.join("; ")}`,
                  ladder: "editing threw; unedited story measured",
                  at: new Date().toISOString(),
                },
              };
            }
            if (!shipping.blocking) {
              console.error(formatMeasurement(shipping, `book ${bookId} — נכשל בחוק 3`));
              law3Blocked = `${shipping.failures.length} failure(s): ${shipping.failures.join("; ")}`;
            }
          } else if (!isHebrewBook) {
            console.warn(`generate-full [${bookId}]: STEP 2b skipped — language=${bookLanguage}. Law 3 was asked for in the prompt but NOT measured: law3.js reads Hebrew only. See LIFEBOOK_SPEC.md §1ב.`);
          }

          // ── STEP 2c: the art director ─────────────────────────────────────
          // Owner ruling 2026-12-08, on seeing twelve pages that each obeyed
          // every rule and still looked alike: "the cover is designed as a
          // picture, the pages are translations of the text." This stage reads
          // the FINISHED story and redesigns the twelve illustration
          // instructions — camera angle, life in the background, a recurring
          // animal with its own small story, one imagination page. It never
          // touches a word of the text.
          //
          // Three deliberate decisions here:
          //  1. Wizard only, gated on `law4`, because the director reads the
          //     declared places and cast. A template carries its own bible.
          //  2. It does NOT run on a book that failed law 3 — that book is about
          //     to be thrown two blocks below, and a text call on it is money
          //     spent on a book nobody will see.
          //  3. One attempt and ONE retry. If the second one fails its gate, or
          //     if the call throws, the BOOK STOPS before the page illustrations
          //     — owner ruling 2026-12-14. See `directorBlocked`.
          //
          //     This reverses what stood here before: "a director that fails
          //     twice is DROPPED and the writer's own imagePrompts ship — it is
          //     an enhancement, not a law." That reasoning is kept in the record
          //     because it is what produced the defect. It is not wrong about
          //     the director's importance; it is wrong about silence. A stage
          //     permitted to vanish without stopping anything is a stage whose
          //     absence is never noticed, and on 2026-12-14 exactly that
          //     happened — a missing import threw on every book, this block's
          //     own catch swallowed it, and the books came out undirected while
          //     the run reported success.
          if (law4 && !law3Blocked) {
            try {
              // ── The side-animal draw + the kinds-to-avoid (owner 2026-12-14) ──
              // Drawn HERE and not with the skeleton, for one reason of ordering:
              // the exclusions need the finished TEXT. The drawn Hebrew names are
              // everyday words (תות, כפתור, פלפל) and the gate below fails a book
              // whose side-character name appears in its own text — with the text
              // already final, that failure could not be fixed by any retry. So
              // the draw reads the book first and never deals a colliding name.
              // The kinds-to-avoid are the background-life memory: what recent
              // books leaned on, this book's director is asked to prefer against.
              const recentDraws = await recentVarietyDraws();
              const sideDraw = drawSideAnimal({ story: generatedBook, storyIdea, recent: recentDraws });
              const avoidKinds = backgroundKindsToAvoid(recentDraws);
              console.log(`generate-full [${bookId}]: הגרלת דמות-המשנה — ${sideDraw.typeHe} בשם ${sideDraw.nameHe}`);
              for (const note of sideDraw.notes || []) console.log(`generate-full [${bookId}]: הגרלת דמות-המשנה — ${note}`);
              if (avoidKinds.length) console.log(`generate-full [${bookId}]: חיי רקע — ספרים אחרונים נשענו על: ${avoidKinds.map(k => BACKGROUND_KINDS[k] || k).join(", ")} — הבמאי התבקש להעדיף סוגים אחרים`);

              let direction = null, dm = null, feedback = "";
              for (let attempt = 1; attempt <= 2; attempt++) {
                const prompt = buildDirectorPrompt(generatedBook, { childGender, sideAnimal: sideDraw, avoidKinds }) +
                  (feedback ? `\n\nYOUR PREVIOUS ANSWER FAILED THESE CHECKS. Fix exactly these and return the whole JSON again:\n${feedback}` : "");
                const data = await callWriterJson(WRITER_MODEL, prompt, `STEP 2c art director attempt ${attempt}`, bookId);
                direction = parseDirection(data);
                // The book's own law-4 standard rides along (2026-12-15, book
                // 392df674): the place-run ceiling the writer was GIVEN is the
                // one the director's safety net measures by. Age 2–4 arm א
                // allows 4 consecutive; a hardcoded 3 here killed a legal book
                // twice. A single-place book was given 12 (the whole book in
                // one place is its brief), and `law4` is null for template
                // books — then the gate falls back to its own default.
                dm = measureDirection(generatedBook, direction, {
                  sideAnimal: sideDraw,
                  maxConsecutivePlace: law4SinglePlace ? 12 : law4?.maxConsecutive,
                });
                if (dm.blocking) break;
                console.warn(`generate-full [${bookId}]: STEP 2c director attempt ${attempt} failed — ${dm.failures.join(" | ")}`);
                feedback = dm.failures.map(f => `- ${f}`).join("\n");
              }
              if (dm?.blocking) {
                // protectAppearance wraps the animal's fixed look, exactly as
                // law 4 wraps a cast member's: it IS appearance text, it is
                // deliberate, it belongs to an invented animal and not to the
                // child, and law 1.3's stripper must not eat it. The sentinels
                // are removed by the filter itself at illustration time.
                const { story: directed, restored } = applyDirection(generatedBook, direction, {
                  compose: composeImagePrompt, protect: protectAppearance, childName,
                });
                // The cross-book memory, written into the SAME varietyDraw object
                // recentVarietyDraws() reads back: the animal's type and names
                // (so the next book is not dealt פיפ again) and the background
                // kinds this book actually used (so the next book's director is
                // told not to lean on them). One object, one save — the existing
                // updateBookField below carries it.
                generatedBook = {
                  ...directed,
                  direction: { ...direction, counts: dm.counts },
                  varietyDraw: generatedBook.varietyDraw ? {
                    ...generatedBook.varietyDraw,
                    sideAnimal: sideDraw.type,
                    sideAnimalNameHe: sideDraw.nameHe,
                    sideAnimalNameEn: sideDraw.nameEn,
                    backgroundKinds: dm.counts.backgroundKindsUsed,
                  } : generatedBook.varietyDraw,
                };
                const plan = formatDirection(generatedBook, direction, dm);
                console.log(`\n${"=".repeat(78)}\nתוכנית הבמאי האמנותי — ספר ${bookId}\n${"=".repeat(78)}\n${plan}\n${"=".repeat(78)}\n`);
                if (restored.length) console.warn(`generate-full [${bookId}]: STEP 2c — characters the code put back on the page because the words name them: ${restored.join(", ")}`);
                // Owner ruling 2026-12-14: the plan files PROTECT NOTHING. They
                // are paper for her eye after the fact; the enforcement is the
                // gate above, and a failed write here costs nothing but paper.
                try {
                  const out = path.join(__dirname, "tools", "debug", `director-plan-${bookId.slice(0, 8)}-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`);
                  fs.writeFileSync(out, plan, "utf8");
                  console.log(`generate-full [${bookId}]: director plan written to ${out}`);
                } catch (e) {
                  console.warn(`generate-full [${bookId}]: could not write the director plan to disk — ${e.message}`);
                }
              } else {
                // Two attempts — the first and its one retry — and the gate
                // still fails. The book stops. Recorded here and thrown below,
                // next to law 3's stop, so the story and both plans are saved
                // and readable before anything is spent on the twelve pages.
                directorBlocked = `the gate failed on both attempts — ${dm?.failures.join(" | ") || "no failures recorded, which is itself wrong"}`;
                console.error(`generate-full [${bookId}]: STEP 2c — the art director FAILED its gate on both attempts. The book STOPS before the page illustrations. ${directorBlocked}`);
              }
            } catch (e) {
              // A throw is the same verdict as a failed gate, and it is the case
              // that actually happened: the missing import of 2026-12-14 landed
              // HERE, not in the gate. This catch used to swallow it and let the
              // book ship without a director at all. It now records the reason
              // and the book stops below, like any other quality-stage failure.
              directorBlocked = `the director threw: ${e.message}`;
              console.error(`generate-full [${bookId}]: STEP 2c — the art director THREW. The book STOPS before the page illustrations. ${e.message}`, e.stack?.split("\n")[1] || "");
            }
          }

          await updateBookField(bookId, { generatedBook });
          console.log(`generate-full [${bookId}]: STEP 2 done — ${generatedBook.pages.length} pages`);
          console.log(`generate-full [${bookId}]: STEP 2 imagePrompts —`, JSON.stringify(generatedBook.pages.map((p, i) => ({ i, imagePrompt: p.imagePrompt }))));

          // Scene plan + framing gate. Reports only — PROTECTS NOTHING (owner
          // ruling 2026-12-14: left as-is on purpose, with that stated). It
          // never blocks, retries, or changes a customer's book. A FAIL here is
          // a signal to the owner that the writer drifted back to one template
          // for twelve pages — a question for her eye, not a verdict.
          // The scene plan, in full, before a single illustration is paid for —
          // owner ruling 2026-12-07. Printed to the log AND written to the debug
          // folder, because a plan she has to go hunting for in a log is a plan
          // she will not read, and the whole point of it is her eye.
          if (law4) {
            const m = measureLaw4(generatedBook, { childAge, childName, standard: law4, singlePlaceRequested: law4SinglePlace });
            const plan = formatPlan(generatedBook, m);
            console.log(`\n${"=".repeat(78)}\nתוכנית הסצנות — ספר ${bookId}\n${"=".repeat(78)}\n${plan}\n${"=".repeat(78)}\n`);
            for (const j of m.judgement) console.log(`generate-full [${bookId}]: law 4 judgement — ${j}`);
            try {
              const out = path.join(__dirname, "tools", "debug", `scene-plan-${bookId.slice(0, 8)}-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`);
              fs.writeFileSync(out, plan, "utf8");
              console.log(`generate-full [${bookId}]: scene plan written to ${out}`);
            } catch (e) {
              // A debug write that fails must never cost a book.
              console.warn(`generate-full [${bookId}]: could not write the scene plan to disk — ${e.message}`);
            }
          }

          // The skeleton draw, reported next to the scene plan and never as a
          // gate. Two of its five fields are measured in the text; the other
          // three can only be checked against the writer's own echo, and a book
          // must not be blocked on the model's word about itself.
          if (variety) {
            console.log(`generate-full [${bookId}]:\n${formatVariety(measureVariety(generatedBook, variety))}`);
          }

          // Despite the word GATE in its log line, this PROTECTS NOTHING — it
          // counts framings and word overlap, prints, and the run continues
          // identically on PASS and on FAIL (owner ruling 2026-12-14: stays
          // display-only, stated out loud).
          const promptCheck = scoreImagePrompts(generatedBook.pages);
          console.log(`generate-full [${bookId}]: GATE prompts ${promptCheck.honoured ? "PASS" : "FAIL"} — framings ${JSON.stringify(promptCheck.counts)}, worst overlap ${(promptCheck.worstOverlap * 100).toFixed(0)}%`);
          promptCheck.reasons.forEach(r => console.warn(`generate-full [${bookId}]: GATE prompts — ${r}`));
        } catch (err) {
          // The English placeholder that used to be built here is DELETED —
          // owner ruling 2026-12-14: "ספר הדמה באנגלית: למחוק לגמרי. כשל בשלב 2
          // = עצירה רועשת, סטטוס נכשל, התראה אליי."
          //
          // What it did, on the record: any throw inside STEP 2 was answered
          // with a 12-page English book ("${childName}'s Magical Adventure",
          // "Page N of ...") written to the DB with updateBookField, and the
          // run carried on to ILLUSTRATE it and report success. Proved in
          // production: two of Milan's books (3511779d, 6d912a62, both
          // 2026-12-01) carry exactly that text — the English preview the owner
          // saw. Worse, because this catch sits AFTER the story save at "STEP 2
          // done", a throw in the gates that follow the save (measureLaw4,
          // formatPlan, scoreImagePrompts) overwrote a GOOD saved story with
          // the placeholder before illustrating it.
          //
          // Now the throw travels to the outer FATAL catch, which is already
          // loud in all three required ways: generationStatus=failed,
          // setGenStage(failed), alertOwnerBookFailed. The story saved at
          // "STEP 2 done" — if the throw came after it — stays in the DB,
          // readable, never overwritten.
          console.error(`generate-full [${bookId}]: STEP 2 FAILED — ${err.message} — the book STOPS (no placeholder, nothing overwritten)`);
          throw err;
        }
      } else {
        // ── Resume run: law 4 has to be recovered, not assumed absent ───────
        // Measured 2026-12-09, owner question: "בעמוד 9 אמא בשמלה ורודה,
        // בשאר העמודים במכנסיים." The fixed outfit IS implemented — the
        // mother's cast look says "a lavender cardigan, and soft gray
        // trousers", and castLookSentence splices it into every page she
        // stands on. It simply never ran. `law4` is assigned inside the STEP 2
        // block, so on a re-run — where the story already exists and STEP 2 is
        // skipped — it stayed null, and `law4 ? castLookSentence(...) : ""`
        // produced an empty string on all twelve pages. The illustrator was
        // handed no outfit for the mother and dressed her freely: on eleven
        // pages it guessed trousers, on page 9 it guessed a dress.
        //
        // The comment on the declaration already claimed this worked
        // ("including on a re-run where STEP 2 is skipped entirely"). It was a
        // statement of intent the code never carried out — which is why the
        // symptom was a quietly plainer book instead of an error.
        //
        // Recovered rather than re-derived from opts: the stored story is the
        // only honest record of what the book was WRITTEN under. A declared
        // `law4` is read straight back; books written before that field
        // existed are recognised structurally — a cast carrying looks is
        // something only the law 4 schema produces, and a template book's
        // scenePlan comes back empty by construction.
        const storedPlan = book.generatedBook?.scenePlan;
        const hasCastLooks = Array.isArray(storedPlan?.cast) && storedPlan.cast.some(c => c?.look);
        if (book.generatedBook?.law4) {
          law4 = book.generatedBook.law4;
          law4SinglePlace = book.generatedBook.law4SinglePlace === true;
          console.log(`generate-full [${bookId}]: resume — law 4 read from the stored book (standard declared)`);
        } else if (hasCastLooks) {
          law4 = law4Standard(childAge);
          console.log(`generate-full [${bookId}]: resume — law 4 recovered from the stored cast (${storedPlan.cast.length} entries). This book predates the stored standard, so the age standard is used.`);
        } else {
          console.log(`generate-full [${bookId}]: resume — no law 4 cast in the stored book; secondary-character looks will not be spliced.`);
        }
      }

      // The stop, placed here and not inside the ladder — see `law3Blocked`.
      // The text and its record are already saved, so the failing story can be
      // read; what does not happen is a single illustration call. The outer
      // catch turns this into generationStatus=failed plus the owner alert.
      if (law3Blocked) {
        // `qualityGate` rides on the error so the outer catch can tell a book
        // STOPPED BY A GATE from a book that crashed. The two get different
        // statuses because they have different futures: a crashed book may be
        // resumed as-is; a gate-stopped book must NOT be — its story is the
        // thing that failed, and illustrating it unchanged just pays for the
        // failure. Owner ruling 2026-12-14 ("מעקף ההמשך").
        const e = new Error(`law 3 BLOCKING failure after the full ladder (extra editor round + pre-edit fallback) — ${law3Blocked}`);
        e.qualityGate = "law 3";
        throw e;
      }

      // The art director's stop, in the same place and for the same reason —
      // owner ruling 2026-12-14. After this line the twelve page illustrations
      // are paid for; before it, nothing but the early cover is.
      //
      // Say the exposure plainly rather than claim a clean stop: the cover is
      // started EARLY, in parallel with the editing stage, which is BEFORE the
      // director exists (see "cover STARTED EARLY"). So a director failure
      // stops the book having spent ~$0.055 on a cover nobody will see, and
      // having saved the ~$0.66 the twelve pages would have cost. The alternative
      // — moving the cover after the director — would add the director's whole
      // latency to every successful book to save five cents on a failing one.
      //
      // Law 3 is checked first on purpose. If both failed, the text failure is
      // the one worth naming: a director gate on a story that breaks law 3 is a
      // measurement of a book that was never going to ship anyway.
      if (directorBlocked) {
        const e = new Error(`art director BLOCKING failure after the retry — ${directorBlocked}`);
        e.qualityGate = "art director";
        throw e;
      }

      // ── The plans gate ─────────────────────────────────────────────────────
      // Owner ruling 2026-12-09: "קודם תוכנית הסצנות ותוכנית הבמאי לעיניי,
      // לפני איורים." Placed HERE and nowhere else, because this is the one
      // line where everything she asked to see already exists and nothing has
      // been paid for yet: the story is written and saved, the law 3 ladder has
      // run and its stop is behind us, the art director has redesigned the
      // twelve instructions, and both plans have been printed and written to
      // tools/debug/. The next statement spends money.
      //
      // Not to be confused with `dumpPromptsOnly`, which stops BEFORE the
      // writing call and therefore has no story, no scene plan and no director
      // plan to show. That flag answers "what prompt do we send"; this one
      // answers "what book did we get, and is it worth illustrating".
      //
      // It stops loudly. A request that quietly produces no illustrations is
      // the failure mode this codebase exists to prevent, so the stop writes
      // generationStatus=stopped_before_images — a value no other path writes —
      // and the stage says so too. Resuming is the ordinary resume run: the
      // story is in the database, the page slots are empty, so POSTing
      // generate-full again without the flag illustrates exactly this plan.
      //
      // The status goes through setGenerationStatus, not updateBookField. It
      // used to be `updateBookField(bookId, { generationStatus: ... })` — and
      // `generationStatus` is not one of the keys updateBookField maps to a
      // column, so that call wrote nothing but `updated_at`. The stop was
      // therefore SILENT, which is the one thing it was written not to be.
      // Proved on book 7ba647d3 (2026-12-09): the gate stopped — no cover, no
      // page images — and its generated_book has no generationStatus key at
      // all, while every book that finished normally has one. The tool that
      // polls for the value (tools/debug/final-check.mjs) could only ever have
      // timed out waiting for it.
      if (opts.stopBeforeImages) {
        console.log(`generate-full [${bookId}]: STOPPED BEFORE IMAGES by request ${elapsed()}. The story, the scene plan and the director plan are saved; no illustration was generated and nothing was charged. Re-POST generate-full without stopBeforeImages to illustrate this exact plan.`);
        setGenStage(bookId, "stopped_before_images");
        // Re-read rather than reuse `book`: the story was saved after `book`
        // was fetched, so `book.generatedBook` is the EMPTY pre-story value and
        // writing it back would delete the very plan this gate exists to show.
        // (`generatedBook` itself is scoped to the STEP 2 try block and is not
        // in scope here — the same shape of mistake as the `book is not
        // defined` bug recorded in the FATAL catch below.)
        const stopBook = await getBookLight(bookId);
        await setGenerationStatus(bookId, stopBook?.generatedBook, {
          generationStatus: "stopped_before_images",
        });
        return;
      }

      // ── STEP 3+4a: Cover + first 2 page images IN PARALLEL ──────────────────
      // Running them together cuts the wait from ~2min to ~60s
      console.log(`generate-full [${bookId}]: STEP 2 done — story written ${elapsed()}, starting cover + priority images in parallel`);
      setGenStage(bookId, "illustrating");

      const bookBeforeImgs = await getBook(bookId);
      const pages          = bookBeforeImgs.generatedBook?.pages || [];
      const title          = bookBeforeImgs.generatedBook?.title    || `The Magical Adventure of ${childName}`;
      const subtitle       = bookBeforeImgs.generatedBook?.subtitle || "A story where you are the hero";
      const existingImages = bookBeforeImgs.fullImages || [];
      const fullImages     = [...existingImages];
      while (fullImages.length < pages.length) fullImages.push(null);

      // ── Load the reference photo — law 1.1/1.2, no route without it ───────
      // referenceBuffer is set once and reused for every page and the cover.
      // There is deliberately NO fallback. A book whose reference photo cannot
      // be loaded is a book whose child cannot be recognised, so it fails here,
      // loudly, instead of quietly producing a stranger.
      if (!croppedPhoto) {
        throw new Error("no reference photo on the book record (croppedPhoto and originalPhoto are both empty) — cannot generate any illustration");
      }
      let referenceBuffer;
      {
        const refRes = await fetch(croppedPhoto);
        if (!refRes.ok) throw new Error(`could not download the reference photo (HTTP ${refRes.status}) from ${croppedPhoto?.substring(0,120)}`);
        referenceBuffer = Buffer.from(await refRes.arrayBuffer());
        if (!referenceBuffer.length) throw new Error("the reference photo downloaded as 0 bytes");
        const refSource = croppedPhoto === book.croppedPhoto ? "croppedPhoto" : "originalPhoto";
        console.log(`generate-full [${bookId}]: referenceBuffer loaded — source=${refSource} url=${croppedPhoto?.substring(0,80)} size=${referenceBuffer.length} bytes`);
      }

      // Build STYLE_LOCK once — same string prepended to every page prompt
      const styleLock = buildStyleLock(illustrationStyle);

      // Hebrew role → bible key mapping
      const HEBREW_ROLE_MAP = {
        "סבא": "saba", "סבתא": "savta",
        "אמא": "ima",  "אבא": "aba",
        "אח":  "ach",  "אחות": "achot",
      };

      // Whole-word matching for the roles above — owner-approved fix 2026-12-06.
      //
      // The old test was `pageText.includes(hebrewRole)`, a substring match, and
      // the two-letter role "אח" (brother) is a substring of ordinary Hebrew:
      // אחרי, אחת, אחד, לאחר, אחורה, אחראי, אחרון, אחיזה, אחר כך. A page whose
      // text merely said "אחרי" was handed `אח: young toddler boy, ...` and the
      // illustrator was asked for a baby brother who is not in the scene — which
      // is exactly what the closed-scene rule forbids (LIFEBOOK_SPEC.md §1א).
      // It did a second kind of damage too: a spurious hint SUPPRESSES the photo
      // pointer, because the page prompt reads `bibleHint || skinToneHint` and
      // `hasFamilyMember` is gated on `!bibleHint`.
      //
      // JS `\b` cannot express this: it is defined over [A-Za-z0-9_], so
      // /\bאח\b/ matches happily inside "אחרי". The boundary is therefore built
      // by hand — no Hebrew letter immediately before (apart from the stacked
      // one-letter prefixes ו ה ל מ כ ב ש, so "האח" and "ולסבתא" still count)
      // and no Hebrew letter immediately after.
      const HEB_LETTER = "\u05D0-\u05EA";
      const roleMatchers = Object.entries(HEBREW_ROLE_MAP)
        // Longest role first. With the boundary in place this no longer changes
        // WHICH roles fire — "אח" can no longer match inside "אחות", because the
        // ו that follows is a Hebrew letter — so it is here for a smaller reason:
        // the hints come out in a stable long-to-short order instead of depending
        // on object key order.
        .sort((a, b) => b[0].length - a[0].length)
        .map(([hebrewRole, bibleKey]) => [
          hebrewRole,
          bibleKey,
          new RegExp(`(?<![${HEB_LETTER}])[והלמכבש]{0,3}${hebrewRole}(?![${HEB_LETTER}])`),
        ]);

      // Names that must not appear in imagePrompts (cause GPT-image to try rendering/distorting them)
      // Built from inputs: childName + any template input fields that look like names
      const bannedNamesInPrompt = [
        childName,
        templateInputs?.dadName,
        templateInputs?.grandpaName,
        templateInputs?.grandmaName,
      ].filter(Boolean).map(n => n.trim()).filter(n => n.length > 1);

      function stripBannedNames(text) {
        if (!bannedNamesInPrompt.length) return text;
        let result = text;
        for (const name of bannedNamesInPrompt) {
          // Remove "Saba <Name>", "<Name>", etc. — case-insensitive word-boundary match
          const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          result = result.replace(new RegExp(`\\b${escapedName}\\b`, "gi"), "");
        }
        // Clean up double spaces left by removal
        return result.replace(/\s{2,}/g, " ").trim();
      }

      // Build character appearance hint from character_bible for a given page text (Hebrew)
      function buildBibleHint(pageText) {
        if (!templateCharacterBible || !pageText) return "";
        const hints = [];
        for (const [hebrewRole, bibleKey, roleRe] of roleMatchers) {
          if (!roleRe.test(pageText)) continue;
          const entry = templateCharacterBible[bibleKey];
          if (!entry || entry._rule) continue; // skip meta-fields
          const appearance = (typeof entry === "string") ? entry : entry.appearance;
          if (!appearance) continue;
          // Law 1.3: "derived from child photo" is a configuration note, not a
          // description of a person, so it becomes a pointer at the photograph
          // WHEREVER it appears — not only when it is the entire value.
          //
          // It used to be `appearance === "derived from child photo"`, an exact
          // equality. Measured 2026-12-06: all four dad-hero entries read
          // "man ~40, skin tone derived from child photo, short brown hair, ..."
          // with the phrase embedded, so that branch never once fired in this
          // template's life and the words "skin tone derived from child photo"
          // went to the image model as though they described someone's face.
          // The old branch is deleted rather than kept beside this one: after the
          // substitution it has nothing left to do, and no template stores the
          // bare form.
          //
          // Everything else in the entry is left alone, including the parents'
          // fixed hair colours in dad-hero (owner ruling 2026-12-06): a stated
          // hair colour is what keeps a secondary character the same person from
          // page to page, and law 1.3 governs the CHILD's appearance, not an
          // adult's. That is also why the bible is deliberately NOT passed
          // through stripAppearanceWords — see the note at generateAnyPage.
          const resolved = appearance.replace(
            /(?:skin tone\s+)?derived from child photo/gi,
            "skin tone matching the child in the reference photo",
          );
          hints.push(`${hebrewRole}: ${resolved}.`);
        }
        return hints.length ? ` Character appearances: ${hints.join(" ")}` : "";
      }

      // ── Page generator — images.edit from the reference photo, only route ──
      async function generateAnyPage(pageIndex) {
        // Law 4: the fixed look of every secondary character standing on this
        // page, written ONCE in the cast list and pasted in here by code — not
        // re-described by the writing model, which is what makes the same
        // character the same character on page 2 and on page 11.
        //
        // Spliced in BEFORE the law 1.3 filter runs, wrapped in protection
        // sentinels. That order is deliberate: the filter still gets to strip an
        // appearance leak the writer put in the scene text, and it structurally
        // cannot touch the look this engine owns. The sentinels are removed by
        // the filter itself, so nothing reaches the illustrator.
        const castLook = law4 ? castLookSentence(bookBeforeImgs.generatedBook, pageIndex, protectAppearance, childName) : "";
        const sceneRaw = pages[pageIndex]?.imagePrompt || "";
        const scene    = stripBannedNames(sanitizeImagePrompt(
          castLook ? `${sceneRaw} ${castLook}` : sceneRaw, `page-${pageIndex}`));
        const pageText = pages[pageIndex]?.text || "";
        console.log(`generate-full [${bookId}]: page-${pageIndex} scene: ${scene}`);

        // character_bible hint (from template) takes priority over the generic one.
        //
        // The bible is appended AFTER sanitizeImagePrompt has run on `scene`, so
        // it never passes through the law 1.3 appearance filter. Audited
        // 2026-12-06 and that is correct, not an oversight:
        //  1. The filter is blunt by design and cannot tell the child from an
        //     adult. Run over the dad-hero bible it deletes "short brown hair" —
        //     the very detail that keeps a secondary character recognisable, and
        //     which the owner ruled on 2026-12-06 must stay — and it also breaks
        //     the photo pointer itself, stripping "skin tone" out of
        //     "skin tone derived from child photo" and leaving a dangling verb.
        //  2. The bible structurally cannot describe the CHILD: every hint is
        //     looked up through HEBREW_ROLE_MAP, which holds six adult/sibling
        //     roles and no key for the hero. Law 1.3 is about the child's
        //     appearance, and this path has no route to it.
        const bibleHint = buildBibleHint(pageText);
        const hasFamilyMember = !bibleHint && /\b(father|mother|dad|mom|grandfather|grandmother|grandpa|grandma|brother|sister|parent|family|siblings?)\b/i.test(scene);
        // Law 1.3: point at the photo, never describe. The old wording spelled the
        // child's skin and hair out in words ("Family members share the child's
        // <skin> and <hair>"), which competes with the reference and causes drift.
        const skinToneHint = (hasFamilyMember && templateSkinToneSource !== "fixed")
          ? " Family members share the skin tone and hair colouring of the child in the reference photo."
          : "";
        // The reference photo is the sole source of child identity — no promptCore text.
        const scenePrompt = `${styleLock} ${scene}${bibleHint || skinToneHint} Portrait orientation. Compose the frame freely — the scene may use the full height of the portrait. Every character's full head, hair, and shoulders visible with clear space above; never cropped at the top. No English text or signs; any visible signage should be blank or in Hebrew. NO text, letters, words, numbers, captions, labels, titles, watermarks, logos, or speech bubbles inside the image.`;
        // Single attempt here — the outer wrapper provides the retry loop.
        const resp = await generatePageImageV2(referenceBuffer, scenePrompt);
        return normalizeImageToBase64(resp?.data?.[0], `${bookId} page-${pageIndex}`);
      }

      // Retry wrapper: up to 2 retries, 180s timeout per attempt.
      // Still returns null on exhaustion so a batch can finish — but under law 1.2
      // a null is no longer an acceptable outcome. Every null is collected and
      // handed to the recovery round below, and anything still missing after that
      // fails the whole book. Nothing is skipped silently.
      async function generatePageImageWithRetry(pageIndex) {
        const MAX_RETRIES = 2;
        const TIMEOUT_MS  = 180000;
        for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
          try {
            const result = await Promise.race([
              generateAnyPage(pageIndex),
              new Promise((_, reject) =>
                setTimeout(() => reject(new Error(`page-${pageIndex} timed out after 180s`)), TIMEOUT_MS)
              )
            ]);
            if (result) return result;
            console.warn(`generate-full [${bookId}]: page-${pageIndex} attempt ${attempt} returned no image`);
          } catch (err) {
            console.warn(`generate-full [${bookId}]: page-${pageIndex} attempt ${attempt} failed: ${err.message}`);
          }
          if (attempt <= MAX_RETRIES) await new Promise(r => setTimeout(r, 3000));
        }
        console.error(`generate-full [${bookId}]: page-${pageIndex} — all ${MAX_RETRIES + 1} attempts failed`);
        return null;
      }

      // Save one finished page image: Storage first, base64 in the DB as fallback.
      // Used by the main batches and by the recovery round, so both store a page
      // the same way and a recovered page is indistinguishable from a first-pass one.
      // Both writes go through withSaveRetry (savewrite.js) — book 7f46cbdb died
      // with its gates passed because one bare fetch blipped in this function's
      // twin below. The Storage fallback fires only after the retries are spent;
      // the DB update, if it stays down, propagates to the existing loud failure.
      async function savePageImage(pageIndex, base64) {
        let imgValue = `data:image/jpeg;base64,${base64}`;
        try {
          const url = await withSaveRetry(`${bookId} page-${pageIndex} storage`,
            () => uploadImageToStorage(bookId, `page-${pageIndex}.jpg`, imgValue));
          if (url) imgValue = url;
        } catch (err) {
          console.warn(`generate-full [${bookId}]: page-${pageIndex} Storage upload failed after retries, using base64: ${err.message}`);
        }
        fullImages[pageIndex] = imgValue;
        await withSaveRetry(`${bookId} page-${pageIndex} db`,
          () => updateBookField(bookId, { fullImages: [...fullImages] }));
      }

      // Log effective style before any scenePrompt is built
      console.log(`generate-full [${bookId}]: effective style → ${safeStyle} → styleLock: ${styleLock?.substring(0,60)}...`);

      // ── Cover — law 1.1: the cover is an illustration of the child too ──────
      // It therefore comes from images.edit on the reference photo, exactly like
      // a page. The old text-to-image cover branch (images.generate from
      // promptCore words) is deleted: it was the one route in the live pipeline
      // that could still ship a cover showing a child nobody recognises, and it
      // broke law 1.3 as well by describing the appearance in words.
      // Owner ruling 2026-12-03: the cover is ONE moment from the story, and the
      // hero appears on it exactly once. The previous version interpolated the
      // WHOLE storyIdea into a single cover prompt — and since a story idea
      // routinely describes several scenes (a kite by day, stars at night, a
      // kitchen), the model obligingly drew all of them: the 2026-12-03 test
      // cover carried a large portrait plus three inset vignettes, four
      // instances of the same child. The old tail said "No character sheet, no
      // multiple poses", which forbids a pose grid but says nothing about a
      // montage, so it was satisfied and silent. Both halves are fixed here —
      // the scene now comes from the writer's single chosen coverMoment, and the
      // ban below names montage, collage, vignettes and repeated figures.
      // The prompt itself lives in buildCoverScenePrompt(), at module level,
      // because since 2026-12-10 it is built from TWO places — here and the
      // early start under the editor — and "the same cover either way" is the
      // whole correctness argument for starting early. One function makes that
      // a fact instead of a promise two copies have to keep.
      const coverScenePrompt = buildCoverScenePrompt(styleLock, bookBeforeImgs.generatedBook);

      let haveCover = !!bookBeforeImgs.coverImage;

      async function generateCoverImage() {
        // The early start, collected. By the time the pipeline reaches here the
        // call has usually been in flight for the whole editing stage, so this
        // await costs nothing. Taken ONCE: `earlyCover` is cleared on
        // collection, so the recovery round that follows a failure draws a
        // fresh cover instead of awaiting a promise that already resolved
        // empty.
        if (earlyCover) {
          const started = earlyCover;
          earlyCover = null;
          // The argument for starting early, re-proved on this book: the early
          // prompt and the prompt the pipeline would build NOW, after the
          // editor, the law 3 ladder and the art director have all had the
          // story, must be the same string. They are built from `coverMoment`
          // and `outfit`, and nothing in those three stages writes either —
          // mergeEditedPages() merges only title/subtitle/text, and
          // applyDirection() returns `{ ...story, pages }`. If they ever
          // differ, the premise is broken, not the cover: the early image is
          // thrown away and the cover is redrawn from the current prompt. A
          // string comparison is certain, so it is allowed to decide.
          if (earlyCoverPrompt && earlyCoverPrompt !== coverScenePrompt) {
            console.error(`generate-full [${bookId}]: ⚠️ THE EARLY COVER IS DISCARDED — the cover prompt CHANGED during the editing stage, which is not supposed to be possible. The early image (~$0.05) is thrown away and the cover is redrawn from the current prompt. early=${earlyCoverPrompt.length} chars, now=${coverScenePrompt.length} chars.`);
            await started.catch(() => {});
          } else {
            const early = await started.catch(() => null);
            if (early) {
              console.log(`generate-full [${bookId}]: cover collected from the early start ${elapsed()} — it was drawn while the editor was working`);
              return early;
            }
            console.warn(`generate-full [${bookId}]: the early cover produced nothing — drawing the cover now instead`);
          }
        }
        const resp = await Promise.race([
          generatePageImageV2(referenceBuffer, coverScenePrompt),
          new Promise((_, reject) => setTimeout(() => reject(new Error("cover timed out after 180s")), 180000))
        ]);
        return normalizeImageToBase64(resp?.data?.[0], `${bookId} cover`);
      }

      // The exact function where book 7f46cbdb died (2026-12-23): Storage upload
      // blipped (fallback worked), then the bare updateBookField fetch blipped
      // too and threw unhandled. Both writes now carry the savewrite.js retry
      // rule — 3 attempts, growing wait — before the existing paths take over.
      async function saveCoverImage(base64) {
        let coverValue = `data:image/jpeg;base64,${base64}`;
        try {
          const coverUrl = await withSaveRetry(`${bookId} cover storage`,
            () => uploadImageToStorage(bookId, "cover.jpg", coverValue));
          if (coverUrl) {
            coverValue = coverUrl;
            console.log(`generate-full [${bookId}]: cover uploaded to Storage`);
          }
        } catch (err) {
          console.warn(`generate-full [${bookId}]: cover Storage upload failed after retries, using base64: ${err.message}`);
        }
        await withSaveRetry(`${bookId} cover db`,
          () => updateBookField(bookId, { coverImage: coverValue }));
        haveCover = true;
      }

      // Run cover + pages 0 and 1 all at once in parallel
      // Cover gets a 180s timeout; pages use generatePageImageWithRetry (2 retries + 180s each)
      const [coverResult, page0Result, page1Result] = await Promise.allSettled([
        haveCover ? Promise.resolve(null) : generateCoverImage(),
        fullImages[0] ? Promise.resolve(null) : generatePageImageWithRetry(0),
        fullImages[1] ? Promise.resolve(null) : generatePageImageWithRetry(1),
      ]);

      if (coverResult?.status === "fulfilled" && coverResult.value) {
        await saveCoverImage(coverResult.value);
      } else if (!haveCover) {
        console.warn(`generate-full [${bookId}]: cover first attempt produced nothing — ${coverResult?.reason?.message || "empty response"} (recovery round will retry)`);
      }
      if (page0Result?.status === "fulfilled" && page0Result.value) await savePageImage(0, page0Result.value);
      if (page1Result?.status === "fulfilled" && page1Result.value) await savePageImage(1, page1Result.value);

      console.log(`generate-full [${bookId}]: STEP 3+4a done — cover + priority images saved ${elapsed()}`);

      // ── The recovery round — law 1.2, nothing is skipped silently ───────────
      // Owner ruling 2026-12-02: before a book may be declared failed it gets
      // one more dedicated round on the illustrations that are still missing —
      // and only those. Each of them has already had 3 attempts inside
      // generatePageImageWithRetry; this round is sequential rather than
      // batched so a rate limit or a transient filter has room to clear.
      //
      // It takes a SCOPE because the payment split (below) creates two finish
      // lines, and each one has to be whole before it is shown to anyone: the
      // preview is cover + pages 0,1, and the book is cover + all 12. Same
      // code, same attempt budget, called twice.
      function listMissing(scope) {
        const m = [];
        if (!haveCover) m.push("cover");
        for (const i of scope) if (!fullImages[i]) m.push(i);
        return m;
      }
      async function recoverMissing(scope, label) {
        let missing = listMissing(scope);
        if (!missing.length) return missing;
        console.warn(`generate-full [${bookId}]: ${label} RECOVERY — ${missing.length} illustration(s) missing [${missing.join(", ")}] ${elapsed()}, running one more round on those only`);
        if (!haveCover) {
          try {
            const base64 = await generateCoverImage();
            if (base64) {
              await saveCoverImage(base64);
              console.log(`generate-full [${bookId}]: ${label} — cover recovered`);
            }
          } catch (err) {
            console.error(`generate-full [${bookId}]: ${label} — cover recovery failed: ${err.message}`);
          }
        }
        for (const pageIndex of missing.filter(m => m !== "cover")) {
          try {
            const base64 = await generatePageImageWithRetry(pageIndex);
            if (base64) {
              await savePageImage(pageIndex, base64);
              console.log(`generate-full [${bookId}]: ${label} — page-${pageIndex} recovered`);
            }
          } catch (err) {
            console.error(`generate-full [${bookId}]: ${label} — page-${pageIndex} recovery failed: ${err.message}`);
          }
        }
        missing = listMissing(scope);
        console.log(`generate-full [${bookId}]: ${label} done ${elapsed()} — ${missing.length ? `still missing [${missing.join(", ")}]` : "all illustrations recovered"}`);
        return missing;
      }

      const allPages = pages.map((_, i) => i);
      const story    = bookBeforeImgs.generatedBook;

      // ── The payment split — owner ruling 2026-12-10 ─────────────────────────
      // Until today a book drew all 13 illustrations (~$0.70) before anyone had
      // paid for any of them. The preview needs three: the cover and pages 0
      // and 1 — exactly what public/preview.js waits for before it enables the
      // pay button. Those three cost ~$0.16. The remaining ten are drawn when
      // the money arrives.
      //
      // The stop is not a new mechanism. generate-full is already resume-safe —
      // a story that exists is not rewritten and a filled image slot is not
      // redrawn — so the webhook simply calls it again and the run picks up at
      // page 2. That is the same path tools/debug/final-check.mjs `draw` has
      // been exercising since 2026-12-09.
      //
      // The preview three are made whole BEFORE the stop. A preview missing its
      // cover is a failed book under law 1.2 whether ten more pages follow or
      // not, and finding that out now saves both the mother's wait and ten
      // illustrations on a book that was never going to ship.
      const previewMissing = await recoverMissing([0, 1], "PREVIEW");
      if (previewMissing.length) {
        await setGenerationStatus(bookId, story, {
          generationStatus: "failed",
          failedPages: previewMissing,
          generationFailedAt: new Date().toISOString(),
        });
        setGenStage(bookId, "failed", `preview illustrations missing: ${previewMissing.join(", ")}`);
        await alertOwnerBookFailed(bookId, childName, previewMissing,
          `the preview illustrations (cover + pages 0,1) could not be produced after the retry and recovery rounds — the remaining ${pages.length - 2} were not attempted and nothing further was charged`);
        console.error(`generate-full [${bookId}]: PREVIEW FAILED ${elapsed()} — book stopped before the paid stage`);
        return;
      }

      // The gate reads the database, not a flag passed in by the caller: the
      // mother pays minutes after the run starts, from a completely different
      // process (the Shopify webhook), so the only current answer lives in the
      // row. getBookLight is enough — purchase_unlocked is not an image column.
      //
      // PAYMENT_SPLIT=false turns the split off and restores one continuous
      // run. It exists for the private local engine, where there is no
      // checkout and no webhook and every book is "unpaid" forever. The
      // DEFAULT is on, because the default has to be the one that cannot spend
      // money by accident: the worst case of the split being on is a book that
      // stops at three illustrations and says so loudly in the log and in the
      // status; the worst case of it being off is $0.54 spent on a book nobody
      // bought.
      const splitAtPayment = process.env.PAYMENT_SPLIT !== "false";
      if (splitAtPayment) {
        const payState = await getBookLight(bookId);
        if (payState?.purchaseUnlocked !== true) {
          await setGenerationStatus(bookId, story, {
            generationStatus: "awaiting_payment",
            previewReadyAt: new Date().toISOString(),
            pagesPending: allPages.filter(i => !fullImages[i]),
          });
          setGenStage(bookId, "awaiting_payment");
          console.log(`generate-full [${bookId}]: PREVIEW READY ${elapsed()} — cover + pages 0,1 drawn, ${allPages.filter(i => !fullImages[i]).length} pages waiting for payment. resumeAfterPayment() continues this exact book when the webhook unlocks it.`);
          return;
        }
        console.log(`generate-full [${bookId}]: already paid — continuing straight into the remaining ${allPages.filter(i => !fullImages[i]).length} pages without stopping`);
      } else {
        console.log(`generate-full [${bookId}]: PAYMENT_SPLIT=false — one continuous run, all ${pages.length + 1} illustrations in this pass`);
      }

      // שלב 4ב: שאר התמונות — במקביל, כל תמונה נשמרת מיד כשמוכנה
      const remaining = [];
      for (let i = 2; i < pages.length; i++) {
        if (!fullImages[i]) remaining.push(i);
      }

      // 10 — owner ruling 2026-12-10: the post-payment stage is ONE wave.
      // Stated honestly, with the history, because the number has now moved
      // twice: 5 → 6 (2026-12-07) → 10. At 5 and at 6 this loop ran two waves,
      // so its duration was the slowest image of wave A plus the slowest of
      // wave B. At 10 there is one wave and the duration is the slowest single
      // image — which is where the minutes come from, not from the batch size
      // being "bigger".
      //
      // What makes 10 safe is not optimism, it is the 429 wait inside
      // generatePageImageV2 (ratelimit.js): a rate-limited call now sleeps for
      // the interval the API itself asks for and retries, up to 6 attempts,
      // instead of failing the page. A 429 has still never actually been
      // OBSERVED on this account, so this raise is the first real test of that
      // wait. If one shows up, it shows up in the log as a wait, not as a hole
      // in the book — and STEP 4c is behind it either way.
      const BATCH_SIZE = 10;
      for (let batchStart = 0; batchStart < remaining.length; batchStart += BATCH_SIZE) {
        const batch = remaining.slice(batchStart, batchStart + BATCH_SIZE);

        // כל תמונה שומרת מיד לDB ברגע שמוכנה — לא מחכה לסוף הbatch
        await Promise.allSettled(batch.map(async (pageIndex) => {
          try {
            const base64 = await generatePageImageWithRetry(pageIndex);
            if (base64) {
              await savePageImage(pageIndex, base64);
              const doneCount = fullImages.filter(Boolean).length;
              console.log(`generate-full [${bookId}]: image ${pageIndex} saved — ${doneCount}/${pages.length} total`);
            }
          } catch (err) {
            console.error(`generate-full [${bookId}]: image ${pageIndex} failed:`, err.message);
          }
        }));
      }

      // ── STEP 4c: the same recovery round, now over the whole book ───────────
      const missing = await recoverMissing(allPages, "STEP 4c");

      // ── STEP 5: Verdict, then the "book ready" email ─────────────────────────
      // A book missing even one illustration is a FAILED book and is never
      // emailed as ready. This reverses fixed-bug #48, which allowed up to 2
      // missing images through — by owner ruling 2026-12-02, under law 1.2.
      if (missing.length) {
        await setGenerationStatus(bookId, story, {
          generationStatus: "failed",
          failedPages: missing,
          generationFailedAt: new Date().toISOString(),
        });
        await alertOwnerBookFailed(bookId, childName, missing,
          `${missing.length} of ${pages.length + 1} illustrations (cover included) could not be produced after the retry and recovery rounds`);
        console.error(`generate-full [${bookId}]: STEP 5 — book FAILED ${elapsed()} — no ready email sent`);
        return;
      }

      await setGenerationStatus(bookId, story, {
        generationStatus: "complete",
        failedPages: [],
        generationFailedAt: null,
      });
      console.log(`generate-full [${bookId}]: STEP 5 — complete ${elapsed()} (${fullImages.filter(Boolean).length}/${pages.length} pages + cover), checking purchaseUnlocked`);
      setGenStage(bookId, "done");
      try {
        // getBookLight sufficient — only need purchaseUnlocked + customerEmail for the email decision
        const completedBook = await getBookLight(bookId);
        console.log(`generate-full [${bookId}]: STEP 5 — purchaseUnlocked=${completedBook?.purchaseUnlocked}, email=${completedBook?.customerEmail || "none"}`);
        // Only send if book was paid (user might not have paid yet — that's ok,
        // email will be triggered again by the payment webhook when they do pay).
        // Group ד: the old condition here also required customerEmail — which
        // routed a PAID book with no recorded address into the "not yet paid"
        // branch below: a wrong log line and total silence, the exact case the
        // no-address alert inside sendBookReadyEmail exists for. Paid is the
        // only gate; the address question belongs to sendBookReadyEmail.
        if (completedBook?.purchaseUnlocked) {
          console.log(`generate-full [${bookId}]: STEP 5 — calling sendBookReadyEmail...`);
          await sendBookReadyEmail(completedBook);
          console.log(`generate-full [${bookId}]: STEP 5 — sendBookReadyEmail done ✅`);
        } else {
          console.log(`generate-full [${bookId}]: STEP 5 — book not yet paid, skipping book ready email (the payment webhook will trigger it on payment)`);
        }
      } catch (emailErr) {
        // Group ד: this catch used to be the last silent path — if the DB read
        // above throws (Supabase down at the finish line), a paid customer may
        // be owed a link and the only trace was one log line. Now it is as
        // loud as every other undelivered-email case, and leaves a local
        // record that survives the DB being the very thing that failed.
        console.error(`generate-full [${bookId}]: STEP 5 — email step crashed: ${emailErr.message}`);
        await alertOwnerEmailNotDelivered(
          { bookId, childName, customerEmail: "", purchaseUnlocked: false, paymentStatus: "UNKNOWN — the email step crashed before it could be read" },
          `STEP 5 email step crashed: ${emailErr.message} — paid status unknown; if this book was paid, the customer has no link`
        );
      }

    } catch (err) {
      // A throw anywhere above — a missing reference photo, a dead story step —
      // is also a failed book, and must be as loud as a missing illustration.
      // Otherwise the only trace is one line in a log nobody is watching.
      //
      // Two statuses, not one, because they ask for opposite treatment on
      // resume (owner ruling 2026-12-14). "failed" = the machinery broke; the
      // saved story (if any) is innocent and a resume may illustrate it.
      // "blocked_by_quality_gate" = a gate measured the saved story and said
      // NO; a resume would illustrate the very thing that was refused, so the
      // entry check at the top of this function turns it away. A plain string
      // match on err.message would rot the first time someone rewords an error,
      // so the verdict travels as a property set where the gate throws.
      const status = err.qualityGate ? "blocked_by_quality_gate" : "failed";
      console.error(`generate-full [${bookId}]: FATAL ERROR — ${err.message}`, err.stack?.split('\n')[1] || '');
      setGenStage(bookId, "failed", err.message);
      try {
        const sofar = await getBookLight(bookId);
        await setGenerationStatus(bookId, sofar?.generatedBook, {
          generationStatus: status,
          ...(err.qualityGate ? { qualityGate: err.qualityGate } : {}),
          failedPages: [],
          generationFailedAt: new Date().toISOString(),
          // The WHY, persisted. Until 2026-12-15 the reason lived only in
          // genStage (process memory) and the console — book 40826baa failed
          // on the place-run gate and the DB knew only "art director". The
          // waiting screen and the monitor both read it from here.
          generationFailedReason: err.message,
        });
        // `book` does not exist in this scope. `book?.childName` reads like it
        // is guarded, but optional chaining does not protect an UNDECLARED
        // identifier — it threw ReferenceError and the owner alert never fired.
        // Proved on book 5906df1a: "could not even record the failure: book is
        // not defined", on the one path whose whole job is to be loud.
        await alertOwnerBookFailed(bookId, sofar?.childName, [], `generation threw: ${err.message}`);
      } catch (statusErr) {
        console.error(`generate-full [${bookId}]: could not even record the failure: ${statusErr.message}`);
      }
    }
}

// ─── The post-payment continuation ───────────────────────────────────────────
// Owner ruling 2026-12-10. The split above stops an unpaid book after the
// preview three. This is the other half of it: the moment the money lands, the
// same book carries on from page 2. Called from every path that unlocks a book
// — the Shopify webhook, the legacy Gumroad webhook, and the manual unlock
// endpoint — because a split that resumes on only one of them would strand a
// paying customer on three illustrations.
//
// "A failure here must be LOUD" was the explicit instruction, and it is the
// reason this wrapper exists at all instead of a bare runBookGeneration() call.
// Three distinct silences are closed:
//
//   1. runBookGeneration swallows its own throws — its catch records the
//      failure and returns normally. So `await` returning is not evidence of
//      success. This function therefore re-reads the row and MEASURES the
//      illustrations with missingIllustrations(), the same function the
//      webhooks use. A verdict, not a hope.
//   2. A throw escaping before that measurement — a dead database, a bad
//      bookId — would otherwise be an unhandled rejection in a detached
//      promise, i.e. a line in a log and a customer who paid for nothing.
//   3. Two webhook deliveries for one order (Shopify retries) would start the
//      book twice and pay twice for the same ten illustrations. `resuming`
//      holds the bookIds already in flight in this process.
//
// It is deliberately NOT awaited by the webhooks: Shopify needs its 200 back,
// and the illustrations take minutes.
const resuming = new Set();
async function resumeAfterPayment(bookId, source) {
  if (resuming.has(bookId)) {
    console.log(`resume-after-payment [${bookId}]: already running (from ${source}) — ignoring the duplicate trigger`);
    return;
  }
  resuming.add(bookId);
  const t0 = Date.now();
  try {
    // The duplicate-generation lock (2026-12-16) changed what "a webhook lands
    // while generate-full is still running" means: runBookGeneration now
    // IGNORES a call for a book already in flight, so charging ahead here
    // would measure a half-written book and declare a false failure — or, in
    // the narrow window where the original run just decided to stop at the
    // preview, strand a paid book. So: wait for the in-flight run to release
    // the lock, THEN measure and resume. The original run re-reads the paid
    // flag at its own split point, so most of the time the wait ends with
    // nothing left to draw. The timeout is generous (a book takes minutes);
    // past it we proceed anyway and let the loud verdict below speak.
    if (generationInFlight(bookId)) {
      console.log(`resume-after-payment [${bookId}]: a generation run is already in flight — waiting for it to finish before judging`);
      const waitStart = Date.now();
      while (generationInFlight(bookId) && Date.now() - waitStart < 20 * 60 * 1000) {
        await new Promise(r => setTimeout(r, 5000));
      }
      if (generationInFlight(bookId)) {
        console.error(`resume-after-payment [${bookId}]: the in-flight run did NOT finish within 20 minutes — proceeding to the verdict anyway`);
      } else {
        console.log(`resume-after-payment [${bookId}]: the in-flight run finished after ${Math.round((Date.now() - waitStart) / 1000)}s — measuring what is left`);
      }
    }
    // getBook, not getBookLight: the light read drops cover_image and
    // full_images, and missingIllustrations() looks at exactly those two — it
    // would have reported every illustration missing on every book.
    const before  = await getBook(bookId);
    const missing = missingIllustrations(before);
    console.log(`resume-after-payment [${bookId}]: triggered by ${source} — ${missing.length} illustration(s) still to draw [${missing.join(", ") || "none"}]`);
    if (!missing.length) {
      console.log(`resume-after-payment [${bookId}]: nothing to draw — the book was already whole`);
      return;
    }

    await runBookGeneration(bookId);

    // The verdict, measured off the row — see silence #1 above.
    const after      = await getBook(bookId);
    const stillShort = missingIllustrations(after);
    const secs       = Math.round((Date.now() - t0) / 1000);
    if (stillShort.length) {
      await setGenerationStatus(bookId, after?.generatedBook, {
        generationStatus: "failed",
        failedPages: stillShort,
        generationFailedAt: new Date().toISOString(),
      });
      await alertOwnerBookFailed(bookId, after?.childName, stillShort,
        `PAID book — the post-payment continuation finished after ${secs}s and ${stillShort.length} illustration(s) are still missing. The customer has paid and has no book.`);
      return;
    }
    console.log(`resume-after-payment [${bookId}]: complete after ${secs}s — all ${(after.generatedBook?.pages?.length || 0) + 1} illustrations present`);
  } catch (err) {
    console.error(`resume-after-payment [${bookId}]: THREW — ${err.message}`, err.stack?.split("\n")[1] || "");
    try {
      const sofar = await getBookLight(bookId);
      await setGenerationStatus(bookId, sofar?.generatedBook, {
        generationStatus: "failed",
        failedPages: [],
        generationFailedAt: new Date().toISOString(),
      });
      await alertOwnerBookFailed(bookId, sofar?.childName, [],
        `PAID book — the post-payment continuation threw before it could finish: ${err.message}`);
    } catch (statusErr) {
      console.error(`resume-after-payment [${bookId}]: could not even record the failure: ${statusErr.message}`);
    }
  } finally {
    resuming.delete(bookId);
  }
}

app.post("/api/books/:bookId/generate-full", async (req, res) => {
  const bookId = req.params.bookId;

  // The hard stop at the door (owner mandate 2026-12-16). The same gate also
  // sits inside every OpenAI-calling function — this check exists so a capped
  // day answers 429 BEFORE a background run starts and half-fails, and so the
  // caller is told instead of watching a book quietly never appear. Fail
  // closed: an unreadable ledger refuses too (the gate throws either way).
  try {
    await assertSpendAllowed("generate-full");
  } catch (err) {
    console.error(`generate-full [${bookId}]: REFUSED at the door — ${err.message}`);
    return res.status(429).json({ status: "error", spendCap: true, message: err.message });
  }

  // The honest duplicate answer. The authoritative lock is inside
  // runBookGeneration (check+add are synchronous there, so this read cannot
  // race it) — this flag only tells the caller the truth about what this
  // call will do: start a book, or start nothing because one is in flight.
  const duplicate = generationInFlight(bookId);

  // Respond immediately so crop.js can redirect to preview
  res.json({
    status: "ok",
    duplicate,
    message: duplicate
      ? "A generation for this book is already running — this call starts nothing (one book, not two)"
      : "Generation started in background",
  });

  // Run everything async — errors are caught and recorded on the book
  runBookGeneration(bookId, {
    mode:           req.body?.mode,
    templateSlug:   req.body?.templateSlug,
    templateInputs: req.body?.templateInputs,
    // Behind a default-off env var, not reachable from a customer page. The
    // flag itself only writes a file and stops, so it cannot cost money or
    // corrupt a book — but it CAN silently refuse to generate one, and a
    // request that quietly produces no book is exactly the kind of failure
    // this codebase is supposed to make loud. So it stays off unless a local
    // run deliberately turns it on.
    dumpPromptsOnly: process.env.ALLOW_PROMPT_DUMP === "true" && req.body?.dumpPromptsOnly === true,
    // Law 4: the standard is settled for both age bands (owner ruling
    // 2026-12-15 — ages 2-4 get arm א: 3 places, up to 4 consecutive pages).
    // law4Standard(childAge) decides by age alone; the per-run variant knob
    // was deleted with the ruling.
    // "The customer's request beats the standard" — but only when she actually
    // made it. This is an explicit flag, never inferred from the story idea:
    // shouldWarnAboutSinglePlace() only warns into the log. When it is set the
    // places standard is off and the scene plan says so in writing.
    singlePlaceRequested: req.body?.singlePlaceRequested === true,
    // The plans gate. Same posture as dumpPromptsOnly and for the same reason:
    // it cannot cost money or corrupt a book, but it CAN refuse to finish one,
    // so it needs both a deliberate env var and an explicit request field. No
    // customer page sends either.
    stopBeforeImages: process.env.ALLOW_PLAN_STOP === "true" && req.body?.stopBeforeImages === true,
  });
});

// ─── What stage is this book at, right now ───────────────────────────────────
// Read-only, and deliberately tiny: the waiting screen polls it every few
// seconds, and it must never carry a base64 image or touch the database.
//
// `stage: null` is a normal answer, not an error — it means this process holds
// no record (the server restarted, or the book finished long ago), and the
// client then falls back to inferring the stage from the book itself, exactly
// as it did before this endpoint existed. The waiting screen must keep working
// without it.
app.get("/api/books/:bookId/stage", (req, res) => {
  const s = genStage.get(req.params.bookId) || null;
  res.json({
    stage:  s?.stage  || null,
    detail: s?.detail || "",
    // How long this stage has been running. The screen uses it to say
    // "still working" honestly instead of implying progress it cannot see.
    seconds: s ? Math.round((Date.now() - s.at) / 1000) : 0,
  });
});

// ─── Regenerate ONE failed illustration ──────────────────────────────────────
// Law 1.2 / owner ruling 2026-12-02: a book is allowed to fail, but a single
// failed page must never force a whole new book. Body: { "target": 3 } for a
// page index, or { "target": "cover" }. Owner-only (requireAdminAuth) — it
// spends an OpenAI image call, so it is never reachable from a customer page.
//
// It works by clearing that one slot and re-running runBookGeneration, which
// skips everything already present. So the regenerated illustration comes from
// the same reference photo, the same style lock and the same prompt as the
// rest of the book — there is no second, divergent prompt path to maintain.
//
// This endpoint REPLACES the old POST /api/books/:bookId/generate-images,
// deleted 2026-12-02: it built the child out of characterPromptCore words and
// called images.generate with no reference photo at all, i.e. it broke laws
// 1.2 and 1.3 on every call, and public/print.js reached it from the browser.
app.post("/api/books/:bookId/regenerate-page", requireAdminAuth, async (req, res) => {
  try {
    const bookId = req.params.bookId;
    const book   = await getBook(bookId);
    if (!book) return res.status(404).json({ status: "error", message: "Book not found" });

    const pages = book.generatedBook?.pages || [];
    if (!pages.length) return res.status(400).json({ status: "error", message: "This book has no story yet — run generate-full first" });

    const raw = req.body?.target;
    const isCover = raw === "cover";
    const pageIndex = Number(raw);
    if (!isCover && !(Number.isInteger(pageIndex) && pageIndex >= 0 && pageIndex < pages.length)) {
      return res.status(400).json({ status: "error", message: `target must be "cover" or a page index 0..${pages.length - 1}` });
    }

    if (isCover) {
      await updateBookField(bookId, { coverImage: null });
    } else {
      const fullImages = [...(book.fullImages || [])];
      while (fullImages.length < pages.length) fullImages.push(null);
      fullImages[pageIndex] = null;
      await updateBookField(bookId, { fullImages });
    }
    console.log(`regenerate-page [${bookId}]: cleared ${isCover ? "cover" : `page-${pageIndex}`}, re-running generation for that slot only`);

    res.json({ status: "ok", target: isCover ? "cover" : pageIndex, message: "Regeneration started in background" });
    runBookGeneration(bookId);
  } catch (err) {
    console.error("regenerate-page error:", err.message);
    if (!res.headersSent) res.status(500).json({ status: "error", message: err?.message || "Failed to start regeneration" });
  }
});

// ─── Image generation progress check ─────────────────────────────────────────
// ─── Update cropped photo (after early generation started) ───────────────────
app.post("/api/books/:bookId/update-photo", async (req, res) => {
  try {
    let { croppedPhoto } = req.body;
    if (!croppedPhoto) return res.status(400).json({ ok: false });

    // Upload to Storage if it's a base64 data URL
    if (croppedPhoto.startsWith("data:")) {
      try {
        const url = await uploadImageToStorage(req.params.bookId, "cropped-photo.jpg", croppedPhoto);
        if (url) {
          console.log(`[UpdatePhoto] uploaded to Storage: ${url}`);
          croppedPhoto = url;
        }
      } catch (err) {
        console.warn(`[UpdatePhoto] Storage upload failed (using base64 fallback): ${err.message}`);
      }
    }

    await updateBookField(req.params.bookId, { croppedPhoto });
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// ─── Resend book link email ───────────────────────────────────────────────────
app.post("/api/books/:bookId/resend-email", async (req, res) => {
  try {
    const book = await getBook(req.params.bookId);
    if (!book) return res.status(404).json({ ok: false, error: "Book not found" });
    if (!book.customerEmail) return res.status(400).json({ ok: false, error: "No email on file" });
    if (!book.purchaseUnlocked) return res.status(403).json({ ok: false, error: "Book not purchased" });
    await sendBookReadyEmail(book);
    console.log(`Resend email: book link sent to ${book.customerEmail}`);
    return res.json({ ok: true });
  } catch (err) {
    console.error("Resend email error:", err.message);
    return res.status(500).json({ ok: false, error: "Failed to send email" });
  }
});

app.get("/api/books/:bookId/image-status", async (req, res) => {
  try {
    const book = await getBook(req.params.bookId);
    if (!book) return res.status(404).json({ status: "error", message: "Book not found" });

    const totalPages    = book.generatedBook?.pages?.length || 0;
    const fullImages    = book.fullImages || [];
    const readyCount    = fullImages.filter(Boolean).length;

    return res.json({
      status: "ok",
      total:  totalPages,
      ready:  readyCount,
      done:   readyCount >= totalPages
    });
  } catch (err) {
    return res.status(500).json({ status: "error", message: err?.message || "Failed" });
  }
});

// ─── What did this customer actually buy? ────────────────────────────────────
// Deliberately NOT folded into GET /api/books/:bookId: preview.html polls that
// endpoint every 3 seconds during generation, and this adds a second table
// lookup that only the delivery page ever needs.
//
// The format is derived, not stored. The Shopify webhook computes it but writes
// it nowhere on the book row, so it is reconstructed from what does persist:
//   print_orders row exists → its own format column ("printed" | "bundle")
//   no row, purchaseUnlocked → "digital"
//   no row, not unlocked     → "none" (not paid)
// A printed-only order deliberately leaves purchaseUnlocked false, so this is
// also the honest answer to "may this customer read the book here?".
app.get("/api/books/:bookId/purchase", async (req, res) => {
  try {
    const book = await getBookLight(req.params.bookId);
    if (!book) return res.status(404).json({ status: "error", message: "Book not found" });

    let format = book.purchaseUnlocked ? "digital" : "none";
    try {
      const printOrder = await getLatestPrintOrderByBookId(req.params.bookId);
      if (printOrder?.format) format = printOrder.format;
    } catch (err) {
      // A print_orders lookup failure must not blank out the delivery page.
      // Falling back to the book row alone degrades to "digital", which is
      // exactly what every pre-print-track book is.
      console.error(`[purchase] print_orders lookup failed for ${req.params.bookId}:`, err.message);
    }

    return res.json({
      status:   "ok",
      format,
      unlocked: book.purchaseUnlocked === true,
      paid:     book.paymentStatus === "paid"
    });
  } catch (err) {
    return res.status(500).json({ status: "error", message: err?.message || "Failed" });
  }
});

// ─── Contact form ─────────────────────────────────────────────────────────────
app.post("/api/contact", async (req, res) => {
  try {
    const { name, email, subject, message } = req.body || {};
    if (!name || !email || !message) {
      return res.status(400).json({ ok: false, error: "Missing required fields" });
    }

    const subjectLabels = {
      "book-issue":   "Issue with my book",
      "payment":      "Payment question",
      "generation":   "Generation took too long",
      "pdf":          "PDF download problem",
      "other":        "Something else",
    };
    const subjectLine = subjectLabels[subject] || subject || "General inquiry";
    const appUrl = process.env.APP_URL || "https://app.lifebooksil.com";
    const adminEmail = process.env.ADMIN_EMAIL || "onlinelifebooks@gmail.com";

    // ── Notify admin ──────────────────────────────────────────────────────────
    // Resend resolves with { error } instead of throwing (proved live
    // 2026-12-14) — without these checks the endpoint answers ok:true while
    // neither mail went anywhere.
    const { error: adminErr } = await resend.emails.send({
      from:    EMAIL_FROM,
      to:      [adminEmail],
      replyTo: email,
      subject: `[Contact] ${subjectLine} — from ${name}`,
      html: `
        <div style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#fdf6ec">
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="background:linear-gradient(135deg,#1a1008,#5c3d1e);padding:24px 32px;border-radius:16px 16px 0 0;text-align:center">
                <span style="font-size:28px">📖</span>
                <div style="font-family:Georgia,serif;font-size:22px;color:#f5d98a;margin-top:6px">New contact message</div>
              </td>
            </tr>
            <tr>
              <td style="background:#fff;padding:24px 32px;border:1px solid #ede0c8;border-top:none;border-radius:0 0 16px 16px">
                <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px">
                  <tr>
                    <td style="padding:8px 12px;background:#fdf6ec;font-weight:700;color:#c8922a;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;width:100px;border-radius:6px 0 0 6px">Name</td>
                    <td style="padding:8px 12px;color:#3a2810;font-size:14px">${name}</td>
                  </tr>
                  <tr>
                    <td style="padding:8px 12px;background:#f5e9d4;font-weight:700;color:#c8922a;font-size:12px;text-transform:uppercase;letter-spacing:0.5px">Email</td>
                    <td style="padding:8px 12px;font-size:14px"><a href="mailto:${email}" style="color:#c8922a">${email}</a></td>
                  </tr>
                  <tr>
                    <td style="padding:8px 12px;background:#fdf6ec;font-weight:700;color:#c8922a;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;border-radius:0 0 0 6px">Topic</td>
                    <td style="padding:8px 12px;color:#3a2810;font-size:14px">${subjectLine}</td>
                  </tr>
                </table>
                <div style="padding:16px;background:#fdf6ec;border-left:3px solid #c8922a;border-radius:4px;font-size:14px;line-height:1.7;color:#3a2810;white-space:pre-wrap">${message.replace(/</g,"&lt;")}</div>
              </td>
            </tr>
          </table>
        </div>
      `,
    });

    // ── Auto-reply to sender ──────────────────────────────────────────────────
    if (adminErr) throw new Error(`Resend rejected the admin notify: ${adminErr.message} (${adminErr.name || adminErr.statusCode || "no code"})`);
    const { error: replyErr } = await resend.emails.send({
      from:    EMAIL_FROM,
      to:      [email],
      subject: "We got your message! 📖",
      html: `
        <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:0;background:#fdf6ec">
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="background:linear-gradient(135deg,#1a1008,#5c3d1e);padding:36px;text-align:center">
                <div style="font-size:36px;margin-bottom:8px">📖</div>
                <div style="font-family:Georgia,serif;font-size:26px;color:#f5d98a">lifebook</div>
                <div style="font-size:11px;color:#c4a87a;margin-top:4px;letter-spacing:2px;text-transform:uppercase">AI Children's Storybooks</div>
              </td>
            </tr>
            <tr>
              <td style="background:#fff;padding:36px;border:1px solid #ede0c8;border-top:none">
                <h2 style="font-family:Georgia,serif;color:#5c3d1e;margin:0 0 12px;font-size:24px">Thanks, ${name}! 🎉</h2>
                <p style="color:#7a6048;line-height:1.7;margin:0 0 20px">We've received your message and will get back to you within <strong>24 hours</strong>.</p>
                <div style="background:#fdf6ec;border-radius:14px;padding:18px;border:1px solid #ede0c8;margin-bottom:24px">
                  <p style="color:#c8922a;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;margin:0 0 8px">Your message</p>
                  <p style="color:#3a2810;line-height:1.7;font-size:14px;margin:0;white-space:pre-wrap">${message.replace(/</g,"&lt;")}</p>
                </div>
                <p style="color:#7a6048;font-size:13px;line-height:1.6;margin:0">
                  While you wait, feel free to <a href="${appUrl}" style="color:#c8922a;text-decoration:none;font-weight:700">visit your book</a> any time.
                </p>
              </td>
            </tr>
            <tr>
              <td style="background:#fdf6ec;padding:16px;text-align:center;border:1px solid #ede0c8;border-top:none;border-radius:0 0 16px 16px">
                <p style="font-size:12px;color:#b09070;margin:0">© 2026 Lifebook · <a href="${appUrl}/contact.html" style="color:#c8922a;text-decoration:none">Contact Us</a></p>
              </td>
            </tr>
          </table>
        </div>
      `,
    });

    if (replyErr) throw new Error(`Resend rejected the auto-reply: ${replyErr.message} (${replyErr.name || replyErr.statusCode || "no code"})`);
    console.log(`Contact form submitted by ${name} <${email}> — topic: ${subjectLine}`);
    return res.json({ ok: true });
  } catch (err) {
    console.error("Contact form error:", err.message);
    return res.status(500).json({ ok: false, error: "Failed to send message" });
  }
});

// ─── Admin: Login ─────────────────────────────────────────────────────────────
app.post("/api/admin/login", async (req, res) => {
  if (!ADMIN_JWT_SECRET || !ADMIN_PASSWORD_HASH) {
    return res.status(503).json({ error: "Admin not configured" });
  }
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  const rl = checkLoginRateLimit(ip);
  if (rl.blocked) {
    return res.status(429).json({
      error: `Too many failed attempts. Try again in ${rl.retryAfterSec} seconds.`
    });
  }
  const { username, password } = req.body || {};
  const usernameOk = username === ADMIN_USERNAME;
  const passwordOk = usernameOk && await bcrypt.compare(password || "", ADMIN_PASSWORD_HASH);
  if (!usernameOk || !passwordOk) {
    console.warn(`[admin] Failed login attempt from ${ip}`);
    return res.status(401).json({ error: "Invalid credentials" });
  }
  resetLoginRateLimit(ip);
  const token = jwt.sign({ username }, ADMIN_JWT_SECRET, { expiresIn: "8h" });
  console.log(`[admin] Login success for "${username}" from ${ip}`);
  return res.json({ token });
});

// ─── Admin: List templates ────────────────────────────────────────────────────
app.get("/api/admin/templates", requireAdminAuth, async (req, res) => {
  const { data, error } = await supabase
    .from("story_templates")
    .select("id, slug, name, description, active, input_schema, illustration_style")
    .eq("active", true)
    .order("created_at", { ascending: true });
  if (error) return res.status(500).json({ error: error.message });
  return res.json({ templates: data });
});

// ─── Admin: Create book ───────────────────────────────────────────────────────
app.post("/api/admin/books/create", requireAdminAuth, async (req, res) => {
  try {
    const { childName, childAge, childGender, customerEmail,
            croppedPhoto, originalPhoto, illustrationStyle } = req.body || {};

    if (!childName || !croppedPhoto) {
      return res.status(400).json({ error: "childName and croppedPhoto are required" });
    }

    const bookId = crypto.randomUUID();
    let croppedUrl  = croppedPhoto;
    let originalUrl = originalPhoto || croppedPhoto;

    try {
      croppedUrl  = await uploadImageToStorage(bookId, "cropped-photo.jpg",  croppedPhoto);
      originalUrl = await uploadImageToStorage(bookId, "original-photo.jpg", originalPhoto || croppedPhoto);
    } catch (storageErr) {
      console.warn("[admin] Storage upload failed, using base64 fallback:", storageErr.message);
    }

    const book = {
      bookId,
      childName:          sanitizeBrandTerms(childName),
      childAge:           String(childAge || ""),
      childGender:        childGender || "",
      storyIdea:          "",
      illustrationStyle:  illustrationStyle || "Soft Storybook",
      croppedPhoto:       croppedUrl,
      originalPhoto:      originalUrl,
      customerEmail:      customerEmail || process.env.ADMIN_EMAIL || "",
      characterReference: null,
      generatedBook:      null,
      coverImage:         null,
      previewImages:      [],
      fullImages:         [],
      selectedFormat:     "digital",
      selectedPrice:      0,
      paymentStatus:      "paid",
      purchaseUnlocked:   true,
      stripeSessionId:    null
    };

    await insertBook(book);
    console.log(`[admin] Book created: ${bookId} — child: ${childName}`);
    return res.json({ bookId });
  } catch (err) {
    console.error("[admin] Create book error:", err.message);
    return res.status(500).json({ error: err.message });
  }
});

// ─── Admin: Generate book (calls existing generate-full internally) ───────────
app.post("/api/admin/books/:bookId/generate", requireAdminAuth, async (req, res) => {
  const { bookId } = req.params;

  const book = await getBookLight(bookId);
  if (!book) return res.status(404).json({ error: "Book not found" });

  res.json({ status: "ok", message: "Generation started" });

  // Delegate to the existing public endpoint — generate-full is completely untouched
  const baseUrl = process.env.APP_URL || `http://localhost:${process.env.PORT || 8080}`;
  fetch(`${baseUrl}/api/books/${bookId}/generate-full`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode:           req.body?.mode           || "template",
      templateSlug:   req.body?.templateSlug   || null,
      templateInputs: req.body?.templateInputs || {}
    })
  }).catch(err =>
    console.error(`[admin] internal generate call failed for ${bookId}:`, err.message)
  );
});

// ─── Admin: Print orders — pending list ───────────────────────────────────────
// Minimal approval station: lists print/bundle orders that are waiting for the
// owner's manual "approve & send to print" click. Each row carries the child name
// and links to the two PDFs the owner reviews before approving.
app.get("/api/admin/print-orders", requireAdminAuth, async (req, res) => {
  try {
    const orders = await listPendingPrintOrders();
    const enriched = await Promise.all(orders.map(async (o) => {
      let childName = "";
      try {
        const book = await getBookLight(o.bookId);
        childName = book?.childName || "";
      } catch { /* name is best-effort only */ }
      return {
        id:            o.id,
        bookId:        o.bookId,
        childName,
        format:        o.format,
        createdAt:     o.createdAt,
        shipping:      o.shipping,
        contentPdfUrl: o.contentPdfUrl,
        coverPdfUrl:   o.coverPdfUrl,
        // Set once the book exists on Bookpod. Present on a card that was
        // approved but stopped at the order gate — it is what lets the station
        // read the book's name back, and what stops a second one being created.
        bookpodBookId: o.bookpodBookId,
      };
    }));
    return res.json({ orders: enriched });
  } catch (err) {
    console.error("[admin] list print-orders error:", err.message);
    return res.status(500).json({ error: err.message });
  }
});

// ─── Admin: Print orders — (re)generate the two PDFs ──────────────────────────
// Guards against a double click starting two concurrent runs for the same order.
const printPdfJobsInFlight = new Set();

// Retry path for a row whose PDFs are missing (book was still generating when the
// webhook landed, a transient Storage error, etc). NEVER touches Bookpod.
app.post("/api/admin/print-orders/:id/generate-pdfs", requireAdminAuth, async (req, res) => {
  const { id } = req.params;
  try {
    const order = await getPrintOrderById(id);
    if (!order) return res.status(404).json({ error: "Print order not found" });
    if (order.status !== "awaiting_admin_approval") {
      return res.status(409).json({ error: `Order is not awaiting approval (status=${order.status})` });
    }

    // Report an unfinished book as a clear 409 instead of burning upscaling credits.
    const readiness = await readPrintReadiness(order.bookId);
    if (!readiness.found) return res.status(404).json({ error: `Book ${order.bookId} not found` });
    if (!readiness.ready) {
      return res.status(409).json({
        error: `הספר עדיין לא מוכן להפקה — ${readiness.have} מתוך ${readiness.need} איורים` +
               `${readiness.hasCover ? "" : ", והכריכה חסרה"}. נסי שוב בעוד כמה דקות.`
      });
    }

    if (printPdfJobsInFlight.has(String(id))) {
      return res.status(409).json({ error: "ההפקה של ההזמנה הזו כבר רצה — המתיני לסיומה." });
    }

    // Generation takes minutes — answer now and work in the background (same
    // pattern as generate-full), so no proxy timeout can kill the run midway.
    printPdfJobsInFlight.add(String(id));
    res.status(202).json({ status: "started" });

    (async () => {
      try {
        console.log(`[admin] print order ${id} (book ${order.bookId}): generating PDFs on request...`);
        const { contentPdfUrl, coverPdfUrl } = await generateAndStorePrintPdfs(order);
        console.log(`[admin] print order ${id}: PDFs ready — content=${contentPdfUrl} cover=${coverPdfUrl}`);
      } catch (err) {
        console.error(`[admin] generate-pdfs for print order ${id} FAILED: ${err.message}`);
      } finally {
        printPdfJobsInFlight.delete(String(id));
      }
    })();
  } catch (err) {
    printPdfJobsInFlight.delete(String(id));
    console.error(`[admin] generate-pdfs for print order ${id} FAILED:`, err.message);
    if (!res.headersSent) return res.status(500).json({ error: err.message });
  }
});

// ─── Admin: Print orders — approve & send to print ────────────────────────────
// !! CONSUMES PRE-PAID BOOKPOD CREDITS + TRIGGERS PHYSICAL PRINTING/SHIPPING !!
// This is the ONLY path that reaches Bookpod. The webhook never does. It runs the
// draft (createBook) and the order (createOrder) together, exactly as the owner
// asked: one click = draft + order. Idempotent on status.
app.post("/api/admin/print-orders/:id/approve", requireAdminAuth, async (req, res) => {
  const { id } = req.params;
  try {
    const order = await getPrintOrderById(id);
    if (!order) return res.status(404).json({ error: "Print order not found" });
    if (order.status !== "awaiting_admin_approval") {
      return res.status(409).json({ error: `Order is not awaiting approval (status=${order.status})` });
    }

    const shipping = printShippingToBookpod(order.shipping);
    if (!shipping.firstName || !shipping.address || !shipping.city) {
      return res.status(400).json({ error: "Order is missing shipping name/address/city — cannot send to print" });
    }

    // WHAT THE OWNER APPROVED IS WHAT GETS PRINTED. We send the exact PDFs she
    // reviewed in the station — downloaded back from Storage — and never re-render
    // here. Missing files are a hard stop: she uses "generate PDFs" and reviews first.
    if (!order.contentPdfUrl || !order.coverPdfUrl) {
      return res.status(409).json({
        error: "אין קבצים מאושרים להזמנה הזו — לחצי קודם על \"הפק קבצים\", בדקי אותם, ורק אז אשרי לדפוס."
      });
    }

    const { bookpod } = await loadPrintModules();

    // Never create the same book twice. Bookpod has no delete, so a second
    // createBook would leave a permanent duplicate in the account — and a first
    // click that reached the book but died on the order (a disabled flag, a
    // network blip) used to do exactly that. The id below is saved the moment
    // the book exists, so a repeat click skips creation and goes straight to
    // the order.
    let bookpodBookId = order.bookpodBookId;

    if (bookpodBookId) {
      console.log(`[admin] approve print order ${id}: book already exists on Bookpod (${bookpodBookId}) — skipping creation`);
    } else {
      console.log(`[admin] approve print order ${id} (book ${order.bookId}): downloading the approved PDFs...`);
      const contentPath = await downloadPdfToTemp(order.contentPdfUrl, `${order.bookId}-content.pdf`);
      const coverPath   = await downloadPdfToTemp(order.coverPdfUrl,   `${order.bookId}-cover.pdf`);

      const book = await getBookLight(order.bookId);
      const bookpodTitle = buildBookpodTitle(book, order.bookId, shipping.lastName);

      console.log(`[admin] approve print order ${id}: creating Bookpod book "${bookpodTitle}"...`);
      bookpodBookId = String(await bookpod.createBook(order.bookId, contentPath, coverPath, {
        title:       bookpodTitle,
        description: `Lifebook order ${order.id} · book ${order.bookId}`,
      }));

      // Save it BEFORE the order. Creating a book costs nothing; losing track of
      // one costs a duplicate we can never remove.
      await updatePrintOrder(order.id, { bookpodBookId });
      console.log(`[admin] approve print order ${id}: book created and saved — bookpodBookId=${bookpodBookId}`);
    }

    console.log(`[admin] approve print order ${id}: !! placing REAL Bookpod order — consuming credits !!`);
    const bpOrder = await bookpod.createOrder(String(bookpodBookId), shipping, order.bookId);

    await updatePrintOrder(order.id, {
      status:         "sent_to_bookpod",
      bookpodBookId:  String(bookpodBookId),
      bookpodOrderId: String(bpOrder.orderId),
    });
    console.log(`[admin] approve print order ${id}: SENT — bookpodBookId=${bookpodBookId} bookpodOrderId=${bpOrder.orderId}`);

    // Tell the customer, but never at the cost of the approval itself: the order
    // is already placed and irreversible by this point, so a mail failure must
    // not turn a successful click into a red error that invites a second one.
    try {
      const bookForEmail = await getBookLight(order.bookId);
      if (bookForEmail) {
        await sendPrintSentToPressEmail(bookForEmail, {
          bookpodOrderId: bpOrder.orderId,
          shopifyOrderId: order.shopifyOrderId,
        });
      }
    } catch (mailErr) {
      console.error(`[admin] approve print order ${id}: sent-to-press email failed:`, mailErr.message);
    }

    return res.json({
      status:         "sent_to_bookpod",
      bookpodBookId:  String(bookpodBookId),
      bookpodOrderId: String(bpOrder.orderId),
      // Always null today: createOrder's response carries no tracking number, and
      // their WordPress plugin never asks for one. Kept deliberately, because
      // Bookpod confirmed in writing (2026-09-06) that a tracking API does exist
      // — this is the seam the "הספר בדרך" email will plug into once we have the
      // endpoint from them. See LIFEBOOK_SPEC.md §5.
      trackingNumber: bpOrder.trackingNumber || null,
    });
  } catch (err) {
    console.error(`[admin] approve print order ${id} FAILED:`, err.message);
    return res.status(502).json({ error: err.message });
  }
});

// ─── 404 handler ─────────────────────────────────────────────────────────────
app.post("/api/books/:bookId/print-pdf", async (req, res) => {
  if (!printAdminOk(req)) return res.status(401).json({ error: "Unauthorized" });
  const { bookId } = req.params;
  const pilotPages = req.body?.pilotPages ?? null;
  res.json({ status: "started", message: "Print PDF generation started — check server logs for progress", bookId, pilotPages });
  (async () => {
    const { createRequire } = await import("module");
    const { generatePrintPDF } = createRequire(import.meta.url)("./print-pdf/print-pdf-generator.cjs");
    await generatePrintPDF(bookId, pilotPages ? { pilotPages } : {});
  })().catch(err => console.error(`print-pdf [${bookId}]: FATAL — ${err.message}`));
});

// ─── Bookpod print supplier — manual, owner-only ──────────────────────────────
// Wiring per LIFEBOOK_SPEC §3: admin-token protected, BOOKPOD_API_TOKEN from env
// only, and createOrder (consumes pre-paid credits + triggers physical printing)
// is HARD-GATED behind an explicit confirm flag so it can never fire by accident.
function printAdminOk(req) {
  // Require a non-empty token that matches. Falls back to the shared literal only
  // as the *expected* value — never treats a missing token as valid (guards the
  // undefined===undefined bypass when ADMIN_TOKEN is unset in the environment).
  const expected = process.env.ADMIN_TOKEN || "lifebook-admin-2024";
  const t = req.headers["x-admin-token"] || req.query.adminToken || req.body?.adminToken;
  return !!t && t === expected;
}
async function loadPrintModules() {
  const { createRequire } = await import("module");
  const requireCjs = createRequire(import.meta.url);
  return {
    gen: requireCjs("./print-pdf/print-pdf-generator.cjs"),
    bookpod: requireCjs("./print-pdf/bookpod-client.cjs"),
  };
}

// NOTE: no balance/price/order-status endpoints — the Bookpod API has none.
// Credits are viewed in the Bookpod dashboard.

// Is the Bookpod connection alive? Asks for upload slots and throws the answer
// away. This is step 1 of 3 of book creation, and on its own it creates nothing:
// no book in the account, no file transferred, no credits touched. Safe to call
// any time — which is the point, since the credentials live only in Railway and
// this is the only way to verify them without producing something real.
app.post("/api/admin/bookpod/check", requireAdminAuth, async (req, res) => {
  try {
    const { bookpod } = await loadPrintModules();
    const stamp = `connection-check-${Date.now()}`;
    const urls = await bookpod.requestUploadUrls(`${stamp}-content.pdf`, `${stamp}-cover.pdf`);
    console.log(`[bookpod] connection check: OK — upload slots granted, nothing created (${urls.contentGsUri})`);
    return res.json({
      ok: true,
      message: "החיבור לבוקפוד תקין — התקבלו כתובות העלאה. לא נוצר ספר ולא נצרכו קרדיטים.",
      gotContentUrl: Boolean(urls.contentUploadUrl),
      gotCoverUrl:   Boolean(urls.coverUploadUrl),
      // The address a real run would attach to the book record. Shown because a
      // book that comes out empty looks identical to a book that came out fine
      // until you can see which object it points at.
      contentGsUri:  urls.contentGsUri,
      coverGsUri:    urls.coverGsUri,
    });
  } catch (err) {
    console.error("[bookpod] connection check FAILED:", err.message);
    return res.status(502).json({ ok: false, error: err.message });
  }
});

// What name does a book ACTUALLY carry in the Bookpod account? Their API has no
// rename and no delete, so a wrong title is permanent — which makes reading the
// stored value back worth more than trusting what we believe we sent. Read-only:
// creates nothing, changes nothing, costs nothing.
app.post("/api/admin/bookpod/verify", requireAdminAuth, async (req, res) => {
  const bookpodBookId = String(req.body?.bookpodBookId || "").trim();
  if (!bookpodBookId) return res.status(400).json({ ok: false, error: "חסר מזהה ספר בוקפוד" });
  try {
    const { bookpod } = await loadPrintModules();
    const info = await bookpod.verifyBook(bookpodBookId);
    console.log(`[bookpod] verify ${bookpodBookId}: found=${info.found} owner=${info.isOwner} title="${info.title}"`);

    // Their two negative answers arrive inside a 200, so they are reported as a
    // clean "no" rather than as a failure of the check itself.
    if (!info.found)   return res.json({ ok: false, error: `ספר ${bookpodBookId} לא נמצא בבוקפוד` });
    if (!info.isOwner) return res.json({ ok: false, error: `ספר ${bookpodBookId} לא שייך לחשבון שלנו` });

    return res.json({
      ok:          true,
      bookpodBookId,
      title:       info.title,
      description: info.description,
    });
  } catch (err) {
    console.error(`[bookpod] verify ${bookpodBookId} FAILED:`, err.message);
    return res.status(502).json({ ok: false, error: err.message });
  }
});

// Generate both PDFs (if missing) and create the book on Bookpod.
// Creating a book consumes NO credits — only an order does. showInStore is false,
// so it stays off Bookpod's public storefront (that flag is store visibility, not
// a draft state — the book itself is real in the account either way).
app.post("/api/books/:bookId/bookpod/create-book", async (req, res) => {
  if (!printAdminOk(req)) return res.status(401).json({ error: "Unauthorized" });
  const { bookId } = req.params;
  res.json({ status: "started", message: "Generating PDFs + creating Bookpod draft — check server logs", bookId });
  (async () => {
    const { gen, bookpod } = await loadPrintModules();
    console.log(`[bookpod] create-book [${bookId}]: generating content PDF...`);
    const content = await gen.generatePrintPDF(bookId, {});
    console.log(`[bookpod] create-book [${bookId}]: generating cover PDF...`);
    const cover = await gen.generateCoverPDF(bookId, {});
    console.log(`[bookpod] create-book [${bookId}]: content=${content.outputPath} cover=${cover.outputPath}`);
    // No print order here, so no family name to disambiguate with — the story
    // title plus the id prefix is what identifies this one in their dashboard.
    const book = await getBookLight(bookId);
    const bookpodTitle = buildBookpodTitle(book, bookId, "");
    console.log(`[bookpod] create-book [${bookId}]: creating "${bookpodTitle}"...`);
    const bookpodBookId = await bookpod.createBook(bookId, content.outputPath, cover.outputPath, {
      title:       bookpodTitle,
      description: `Lifebook book ${bookId}`,
    });
    console.log(`[bookpod] create-book [${bookId}]: book created — bookpodBookId=${bookpodBookId} (no credits consumed)`);
  })().catch(err => console.error(`bookpod create-book [${bookId}]: FATAL — ${err.message}`));
});

// !! CONSUMES PRE-PAID CREDITS + TRIGGERS PHYSICAL PRINTING/SHIPPING !!
// Hard-gated: requires body.confirm === "SEND-TO-PRINT" (explicit owner approval).
// Without it, returns 428 and does NOT call Bookpod. Never wire this to an
// automated flow — it is a deliberate, manual, owner-approved click only.
app.post("/api/books/:bookId/bookpod/create-order", async (req, res) => {
  if (!printAdminOk(req)) return res.status(401).json({ error: "Unauthorized" });
  const { bookId } = req.params;
  const { bookpodBookId, shipping, confirm } = req.body || {};
  if (confirm !== "SEND-TO-PRINT") {
    return res.status(428).json({
      status: "confirmation_required",
      message: "This places a REAL print order (consumes credits + ships a physical book). " +
               "Re-send with body.confirm = \"SEND-TO-PRINT\" to proceed.",
    });
  }
  if (!bookpodBookId) return res.status(400).json({ error: "bookpodBookId required" });
  if (!shipping || !shipping.firstName || !shipping.address || !shipping.city) {
    return res.status(400).json({ error: "shipping {firstName, lastName, email, phone, address, city, postalCode} required" });
  }
  try {
    const { bookpod } = await loadPrintModules();
    console.log(`[bookpod] create-order [${bookId}]: !! OWNER-CONFIRMED real order — consuming credits !!`);
    const order = await bookpod.createOrder(String(bookpodBookId), shipping, bookId);
    console.log(`[bookpod] create-order [${bookId}]: orderId=${order.orderId} status=${order.status}`);
    res.json({ status: "ok", ...order });
  } catch (err) {
    console.error(`bookpod create-order [${bookId}]: ${err.message}`);
    res.status(502).json({ status: "error", message: err.message });
  }
});

app.use((req, res) => {
  if (req.path.startsWith("/api/") || req.path.startsWith("/webhooks/")) {
    return res.status(404).json({ status: "error", message: "Not found" });
  }
  res.status(404).sendFile(path.join(__dirname, "public", "404.html"));
});

// ─── Print PDF generation (manual, owner-only) ────────────────────────────────


// ─── Start server ─────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 8080;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
