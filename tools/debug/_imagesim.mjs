// Image-to-image similarity — owner item 4, 2026-12-13. Free: sharp only, no
// model call, no network, no DB. Nothing here ever blocks a book.
//
// Why it exists. Every other repetition gate in this repo reads WORDS — the
// deed, the place, the staging, the central object, the camera angle. A book can
// pass all of them and still hand her two pages that look like one page, because
// the words were different and the picture was not. This measures the pixels
// that actually came back.
//
// It marks for her eye. It is deliberately not a gate: the illustrations are
// already paid for by the time they can be compared, so there is nothing left to
// block, and "two pages look alike" is exactly the ambiguous judgement that goes
// to the human eye rather than to an automatic verdict.
//
// ── WHAT THIS CAN AND CANNOT SEE ──────────────────────────────────────────────
// Read this before trusting it. Of the four groups she found by eye in book
// 58ed6731, pixels can honestly deliver ONE:
//
//   · cover + page 8 — the same purple chalk whale, the same two children sitting
//     on it, MIRRORED. That is a pixel fact and this finds it, hard.
//   · pages 9/10/11, pages 3/5, pages 0/2/6 — the same cast in the same
//     configuration doing the same kind of thing. Different rooms, different
//     compositions, different colours. No pixel measurement reaches those; they
//     are a semantic repeat, and they are what the WORD gates are for — the deed,
//     the cast in frame, the staging, the central object, the place run.
//
// This file is therefore the second half of a pair, not a replacement for the
// first. Said plainly so the next person does not tune the thresholds until the
// semantic groups light up: that tuning is reachable, and it costs 34 marks on
// 78 pairs, which is noise, and noise is how a true finding gets dismissed.
//
// ── TWO THINGS THE OBVIOUS VERSION GETS WRONG ─────────────────────────────────
//
// 1. MIRRORING. The first version of this file scored cover-with-page-8 at
//    Hamming 45 — the WORST structure score of all 78 pairs — for the pair she
//    named first. A horizontal flip inverts every left-brighter-than-right
//    comparison a difference hash makes, so a mirrored copy reads as the
//    opposite of itself. Every measurement here is therefore computed against
//    both the image and its mirror, and the better of the two is kept.
//
// 2. THE BOOK IS A CONSTANT. Thirteen illustrations of one child, in one style,
//    by one model, share their palette and their light by construction. Measured
//    in absolute terms every pair in a book looks similar — the histogram
//    intersection across all 78 pairs of 58ed6731 ran 53%–90% with her pairs
//    scattered through the middle. This is the same mistake the text gate made
//    with the consistency block it injected into every page, and it has the same
//    fix: subtract what every pair shares. Each metric is turned into a z-score
//    WITHIN ITS OWN BOOK, so the question becomes "is this pair unusually alike
//    for this book" rather than "is this pair alike", and the threshold stops
//    depending on the style.
//
// ── THE THREE MEASUREMENTS ────────────────────────────────────────────────────
//   · structure (dHash, 64 bits off a 9×8 grey). Where the edges are, and
//     nothing about brightness or colour — so it survives a palette change and
//     still says "same layout, same figure in the same place".
//   · tone (8×8 luminance map). The magnitudes dHash throws away: dHash keeps
//     only the sign of each comparison, so a dark page and a bright page with
//     the same layout score identically there.
//   · colour (6×9 block RGB). Deliberately BLOCK-wise and not a global
//     histogram. "The same purple whirl" is purple in the same PLACE; a global
//     histogram answers "is there purple", which every page of a purple book
//     answers yes to.
import sharp from "/Users/lilybendavid/node_modules/sharp/dist/index.cjs";

// Thresholds live here, in one object, named, so a calibration decision is a
// visible diff and not a number buried in an expression.
//
// Calibrated against book 58ed6731 — the book she stopped on — so that the pair
// she named first, and no other, is marked. A threshold chosen against anything
// but a real complaint is a threshold chosen to make a test pass.
export const MARK = {
  // How many standard deviations above this book's own mean similarity a pair
  // must sit before it is worth her time. 3σ on 78 samples is roughly one false
  // mark per ten books, which is the right trade when a false mark costs her a
  // glance and a missed one costs a reprint.
  sigma: 3,
  // A floor as well as a z-score, so a book of thirteen near-identical pages
  // cannot have a low spread and therefore no outliers. If a pair is this close
  // in absolute terms it is marked whatever the rest of the book does.
  absStructure: 14,
};

// A page is flagged for the print-brightness check by her own ruling of
// 2026-12-13 ("a night page or a dark interior is marked on the sheet"). The two
// numbers come from the measurement already recorded in CLAUDE.md: a children's
// illustration sits at mean luminance 140–170, and the dark book that prompted
// that card ran 45–104 with 16–75% of each page below luminance 60.
export const DARK = { meanLum: 120, shadowMass: 20 };

const dhashOf = (d, W, H, flip) => {
  const bits = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W - 1; x++) {
      // On the mirror, column x compares against its right neighbour read from
      // the other end of the row — computed rather than re-decoded, so the two
      // hashes are guaranteed to come from identical pixels.
      const l = flip ? d[y * W + (W - 1 - x)] : d[y * W + x];
      const r = flip ? d[y * W + (W - 2 - x)] : d[y * W + x + 1];
      bits.push(l > r ? 1 : 0);
    }
  return bits;
};
const flipRows = (arr, W, H, stride = 1) => {
  const out = new Array(arr.length);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      for (let c = 0; c < stride; c++)
        out[(y * W + x) * stride + c] = arr[(y * W + (W - 1 - x)) * stride + c];
  return out;
};

// One decode, four reductions. Everything downstream is 8-bit raw, so there is
// no JPEG artefact left to measure and no colour profile to argue about.
export async function fingerprint(buf) {
  const base = sharp(buf).removeAlpha();

  const d = await base.clone().resize(9, 8, { fit: "fill" }).greyscale().raw().toBuffer();
  const structure = dhashOf(d, 9, 8, false);
  const structureM = dhashOf(d, 9, 8, true);

  const t = Array.from(await base.clone().resize(8, 8, { fit: "fill" }).greyscale().raw().toBuffer());
  const tone = t, toneM = flipRows(t, 8, 8);

  const c = Array.from(await base.clone().resize(6, 9, { fit: "fill" }).raw().toBuffer());
  const colour = c, colourM = flipRows(c, 6, 9, 3);

  // Brightness, for the print mark. Measured on a real-resolution greyscale, not
  // on the 8×8 map, so the shadow mass is a true pixel count.
  const g = await base.clone().resize(128, 192, { fit: "fill" }).greyscale().raw().toBuffer();
  let sum = 0, dark = 0;
  for (const v of g) { sum += v; if (v < 60) dark++; }
  const meanLum = sum / g.length, shadowMass = (dark / g.length) * 100;

  return {
    structure, structureM, tone, toneM, colour, colourM,
    meanLum: Math.round(meanLum * 10) / 10,
    shadowMass: Math.round(shadowMass * 10) / 10,
    isDark: meanLum < DARK.meanLum || shadowMass > DARK.shadowMass,
  };
}

const ham = (x, y) => { let n = 0; for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) n++; return n; };
const mad = (x, y) => { let s = 0; for (let i = 0; i < x.length; i++) s += Math.abs(x[i] - y[i]); return s / x.length; };
const r1 = v => Math.round(v * 10) / 10;

// Each metric is a DISTANCE — smaller is more alike — and each is taken against
// the mirror as well, keeping whichever orientation matches better. `mirrored`
// records which won, because "the same picture flipped" is a different and much
// more damning finding than "two similar pictures", and she should see which one
// she is looking at.
export function comparePair(a, b) {
  const s = ham(a.structure, b.structure), sM = ham(a.structure, b.structureM);
  const t = mad(a.tone, b.tone), tM = mad(a.tone, b.toneM);
  const c = mad(a.colour, b.colour), cM = mad(a.colour, b.colourM);
  return {
    structure: Math.min(s, sM),
    tone: r1(Math.min(t, tM)),
    colour: r1(Math.min(c, cM)),
    mirrored: sM < s && cM < c,
  };
}

// Every pair, not only neighbours — her correction of 2026-12-13, and the whole
// reason 3-with-5 and 0-with-2-with-6 were askable at all. 13 illustrations is
// 78 pairs, free in wall-clock too.
//
// The z-scores are computed across exactly these pairs, so a book is measured
// against itself. With 78 samples that is a stable enough spread to divide by;
// below about 20 pairs it would not be, hence the guard.
export function allPairs(items) {
  const out = [];
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++)
      out.push({ i, j, ...comparePair(items[i].fp, items[j].fp) });
  if (out.length < 3) return out.map(p => ({ ...p, z: 0, marked: false }));

  const z = (key) => {
    const v = out.map(p => p[key]);
    const mean = v.reduce((x, y) => x + y, 0) / v.length;
    const sd = Math.sqrt(v.reduce((x, y) => x + (y - mean) ** 2, 0) / v.length) || 1;
    // Negated: a SMALL distance becomes a LARGE positive z, so every z in this
    // file points the same way — more positive means more alike.
    out.forEach((p, i) => { p[`z${key}`] = r1(-(v[i] - mean) / sd); });
  };
  z("structure"); z("tone"); z("colour");

  const enough = out.length >= 20;
  for (const p of out) {
    // The MINIMUM of the three, not the average. A pair is only remarkable if it
    // is remarkable on every axis at once: same layout AND same light AND same
    // colours in the same places. Averaging lets one extreme metric carry a pair
    // that is alike in one way only — which, in a book where every page shares a
    // palette by construction, is most of them.
    p.z = Math.min(p.zstructure, p.ztone, p.zcolour);
    p.marked = (enough && p.z >= MARK.sigma) || p.structure <= MARK.absStructure;
  }
  return out;
}

// The short Hebrew reason, for the red bar on the sheet.
export const whyHe = (p) =>
  `${p.mirrored ? "תמונת ראי · " : ""}מבנה ${p.structure} · אור ${p.tone} · צבע ${p.colour} · ${p.z}σ`;
