// composition-gate.js — prompt gate for the story writer.
//
// It reads the twelve imagePrompts before a single image is paid for and asks
// two questions: is each page framed differently from its neighbours, and is
// each page really its own scene rather than a restatement of another page.
//
// Deterministic and free — no AI call. It reports only; it never blocks or
// mutates the customer pipeline.
//
// The square-as-canvas scorer that used to live here was retired on 2026-08-24
// together with the contract it verified: the printed page became 19x28.5cm
// (2:3), the same proportion as the illustration, so there is no square crop to
// protect against and nothing to keep out of a bottom strip. See LIFEBOOK_SPEC.md.

// The framings the writer must choose from, in the exact wording it is told to
// open each imagePrompt with. Longest-first so "close-up" cannot shadow a
// longer framing that happens to share a prefix.
const FRAMINGS = [
  "wide establishing shot",
  "full-body shot",
  "medium shot",
  "close-up",
];

// Words that appear in every prompt by construction — style lock, identity
// rules, no-text rules. Counting them would make any two prompts look alike.
const BOILERPLATE = new Set([
  "the", "and", "with", "her", "his", "she", "for", "into", "from", "that",
  "this", "are", "was", "were", "has", "have", "not", "but", "all", "out",
  "illustration", "illustrations", "image", "picture", "scene", "style",
  "storybook", "children", "childrens", "book", "page", "render", "rendered",
  "rendering", "digital", "art", "artwork", "painting", "painted", "pixar",
  "disney", "soft", "cinematic", "lighting", "light", "colour", "color",
  "colours", "colors", "detailed", "detail", "quality", "high", "beautiful",
  "warm", "gentle", "same", "child", "character", "girl", "boy", "kid",
  "text", "letters", "words", "numbers", "writing", "captions", "labels",
  "speech", "bubbles", "any", "kind", "inside", "shot", "wide", "close",
  "establishing", "full", "body", "medium", "camera", "view", "angle",
]);

// The spans this engine splices into every imagePrompt itself. BOILERPLATE
// above is a fixed word list and cannot know any of them: the cast-look block
// is written per book, and the outfit sentence names this book's clothes.
//
// Why this exists (owner ruling 2026-12-13). On book 58ed6731 the gate reported
// "pages 10 and 11 are 72% the same scene". I dismissed the warning because I
// could see the number was inflated by injected text — and the owner then found
// by eye that those pages really do repeat. The warning was right; I used the
// weakness of its arithmetic as a reason to disbelieve its conclusion. The rule
// that came out of it: fix the number so it is worth believing, never argue
// with the warning.
//
// Measured on that book: 42–52% of the content words of every page were
// injection, 28 of the 66 pairs sat above the 0.6 threshold, and the worst pair
// was only 2 points clear of the twelfth-worst. A gate that fires on 42% of all
// pairs is not reporting, it is static.
//
// Removed by STRUCTURE, not by a word list: law1.js's own [[keep]] sentinels
// and the two sentence templates composeImagePrompt() writes. A per-book word
// list would have to be rebuilt every book and would silently rot.
const KEEP_BLOCK = /\u2063?\[\[keep\]\][\s\S]*?\[\[\/keep\]\]\u2063?/g;
const OUTFIT_SENTENCE = /\bThe hero is wearing\b[^.!?]*[.!?]?/gi;
const HANDS_SENTENCE = /\bThe hero's hands are\b[^.!?]*[.!?]?/gi;

export function sceneOnly(s) {
  return String(s ?? "")
    .replace(KEEP_BLOCK, " ")
    .replace(OUTFIT_SENTENCE, " ")
    .replace(HANDS_SENTENCE, " ");
}

function contentWords(s, raw = false) {
  return new Set(
    (raw ? String(s ?? "") : sceneOnly(s))
      .toLowerCase().replace(/[^a-z\s-]/g, " ").split(/[\s-]+/)
      .filter(w => w.length > 2 && !BOILERPLATE.has(w))
  );
}

// Exported so the two-direction proof can measure the same arithmetic the gate
// uses, with and without the cleanup, instead of reimplementing it.
export function pairOverlap(a, b, { raw = false } = {}) {
  const A = contentWords(a, raw), B = contentWords(b, raw);
  if (!A.size || !B.size) return 0;
  let shared = 0;
  for (const w of A) if (B.has(w)) shared++;
  return shared / Math.min(A.size, B.size);
}

// The line above which two prompts are called one scene. Measured, not chosen.
//
// The old 0.6 was calibrated on a scale that still counted the injected text:
// 28 of 58ed6731's 66 pairs cleared it, and the worst pair led the twelfth-worst
// by two points. On the cleaned scale that book's 66 pairs land like this —
//    10↔11  0.4468   ← the pair the owner confirmed by eye
//     1↔9   0.4035   ┐ different moments that share a place and its furniture:
//     2↔3   0.4000   │ legitimate continuity, must stay quiet
//     3↔4   0.4000   ┘
// — and the synthetic cases in tools/debug/overlap-both-directions.mjs put two
// unrelated scenes at 0.00 and one scene written twice at 0.48. 0.42 sits in
// the only real gap, firing on the owner-confirmed pair and on nothing else.
//
// Four points of margin is thin, and that is stated rather than smoothed over:
// it is why this gate reports and never blocks. Erring toward firing is the
// cheap direction — a false positive costs one line in a report she reads.
const SAME_SCENE = 0.42;

/**
 * Verify the story writer honoured the authoring rules, before any image is paid for.
 * Reports only — the caller decides what to do.
 *
 * WHAT THIS GATE CANNOT DO (measured 2026-12-13, so it is not asked of it
 * again). It compares WORDS. The owner found four groups of near-identical
 * pages in 58ed6731 by eye, and on the cleaned scale her clearest pair, 0 and
 * 6, scores 13% — the LOWEST of all 66 pairs in that book. Two pages can draw
 * the same picture out of different nouns: a bench and a floor, a knee and a
 * board. Repeated staging is counted in director.js, where every page declares
 * its action, object, staging and pose from closed lists; repeated PICTURES are
 * compared image-to-image after the illustrations exist, and marked on the
 * owner's sheet. This gate's remaining job is narrow and worth keeping: two
 * prompts that literally restate each other.
 *
 * @param {Array<{text:string, imagePrompt:string}>} pages
 */
export function scoreImagePrompts(pages) {
  const prompts = pages.map(p => String(p?.imagePrompt || ""));
  const counts = Object.fromEntries(FRAMINGS.map(f => [f, 0]));
  const missingFraming = [];

  prompts.forEach((p, i) => {
    const lower = p.toLowerCase();
    const found = FRAMINGS.find(f => lower.startsWith(f));
    if (found) counts[found]++;
    else missingFraming.push(i);
  });

  // Worst pairwise overlap tells us whether the book is really twelve scenes.
  let worst = 0, worstPair = null;
  for (let i = 0; i < prompts.length; i++) {
    for (let j = i + 1; j < prompts.length; j++) {
      const o = pairOverlap(prompts[i], prompts[j]);
      if (o > worst) { worst = o; worstPair = [i, j]; }
    }
  }

  const reasons = [];
  if (missingFraming.length) reasons.push(`pages ${missingFraming.join(", ")} do not open with a framing`);
  if (counts["wide establishing shot"] < 3) reasons.push(`only ${counts["wide establishing shot"]} wide establishing shots (needs 3)`);
  if (counts["full-body shot"] < 3) reasons.push(`only ${counts["full-body shot"]} full-body shots (needs 3)`);
  if (counts["close-up"] > 2) reasons.push(`${counts["close-up"]} close-ups (max 2)`);
  if (worst > SAME_SCENE) reasons.push(`pages ${worstPair?.[0]} and ${worstPair?.[1]} are ${(worst * 100).toFixed(0)}% the same scene`);

  return { honoured: reasons.length === 0, counts, worstOverlap: worst, worstPair, reasons };
}
