// Law 2 enforcement — owner mandate 2026-12-16 (group ג of the launch shell).
// LIFEBOOK_SPEC.md §1א, law 2: "Measure the pixels that actually came back —
// never trust the request. Not exactly 2:3 = a failure, not a silent crop."
//
// Until today that sentence was enforced only by the owner's eye over the
// contact sheet (tools/debug/sheet.mjs), AFTER a book existed. This module
// moves the measurement into the pipeline itself: every image the model
// returns passes through normalizeImageToBase64() below — the single funnel
// for all three draw sites (early cover, page, cover) — and an image whose
// actual pixels are not exact 2:3 portrait is REFUSED before it can be saved,
// shown, or printed. The refusal is a throw, so it rides the existing law-1.2
// machinery: a refused image is a failed attempt → retry → recovery round →
// the book fails loudly. Never a crooked page in front of a parent.
//
// In its own module for the same reason as spend.js and the law files:
// server.js cannot be imported by a test — importing it starts a listening
// server — and a test that re-types the rule tests a copy of the rule, not
// the rule. tools/law2-proof.mjs imports THIS file.
//
// The dimensions are read from the image HEADER bytes (PNG IHDR, JPEG SOF,
// WebP VP8/VP8L/VP8X), not by decoding the image. Deliberate: sharp is not a
// dependency of this repo (tools/debug/sheet.mjs borrows it from outside),
// and a full decode of every illustration would buy nothing — the header IS
// where the pixel count lives. ~60 lines of parsing instead of a new
// dependency in the money path.
//
// The gate FAILS CLOSED: an image whose format cannot be recognised or whose
// header cannot be read is refused exactly like a wrong-sized one. An
// illustration that cannot be measured cannot be proven legal, and law 2
// forbids trusting the request.

export class Law2Error extends Error {
  constructor(message) {
    super(message);
    this.name = "Law2Error";
    this.law2 = true;
  }
}

// What the pipeline requests from images.edit. The LAW is the ratio — exact
// 2:3 portrait — so the hard stop fires on the ratio. A conforming ratio at
// an unexpected size (say 512×768) is logged loudly but allowed through:
// gates block only on certainty, and the spec's own wording makes 2:3 the
// iron rule and 1024×1536 the means of achieving it.
export const LAW2_EXPECTED = { width: 1024, height: 1536 };

export function isExact23(width, height) {
  return width > 0 && height > 0 && width * 3 === height * 2;
}

// ── Header readers — one per format the model could plausibly return ─────────

function pngSize(buf) {
  // 8-byte signature, then the IHDR chunk must come first: 4 length + "IHDR"
  // + 4 width + 4 height. Anything shorter or mislabeled is unmeasurable.
  if (buf.length < 24) throw new Error("PNG too short to contain IHDR");
  if (buf.toString("ascii", 12, 16) !== "IHDR") throw new Error("PNG first chunk is not IHDR");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), format: "png" };
}

function jpegSize(buf) {
  // Walk the marker segments until a start-of-frame (SOF0–SOF15, minus the
  // non-frame markers C4/C8/CC). The frame header carries height then width.
  let off = 2;
  while (off + 9 < buf.length) {
    if (buf[off] !== 0xff) throw new Error(`JPEG marker expected at byte ${off}, found 0x${buf[off].toString(16)}`);
    let marker = buf[off + 1];
    while (marker === 0xff && off + 2 < buf.length) { off += 1; marker = buf[off + 1]; } // fill bytes
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { off += 2; continue; }   // standalone
    if (marker === 0xd9 || marker === 0xda) break; // EOI / start of scan — no SOF seen
    const len = buf.readUInt16BE(off + 2);
    if (len < 2) throw new Error("JPEG segment with impossible length");
    const isSOF = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSOF) {
      return { height: buf.readUInt16BE(off + 5), width: buf.readUInt16BE(off + 7), format: "jpeg" };
    }
    off += 2 + len;
  }
  throw new Error("JPEG ended before a start-of-frame header");
}

function webpSize(buf) {
  if (buf.length < 30) throw new Error("WebP too short to contain a size header");
  const fourCC = buf.toString("ascii", 12, 16);
  if (fourCC === "VP8X") {
    // Extended format: 24-bit little-endian canvas size minus one.
    const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { width: w, height: h, format: "webp" };
  }
  if (fourCC === "VP8L") {
    if (buf[20] !== 0x2f) throw new Error("WebP VP8L missing its signature byte");
    const b0 = buf[21], b1 = buf[22], b2 = buf[23], b3 = buf[24];
    const w = 1 + (((b1 & 0x3f) << 8) | b0);
    const h = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
    return { width: w, height: h, format: "webp" };
  }
  if (fourCC === "VP8 ") {
    const w = buf.readUInt16LE(26) & 0x3fff;
    const h = buf.readUInt16LE(28) & 0x3fff;
    return { width: w, height: h, format: "webp" };
  }
  throw new Error(`WebP with unknown chunk "${fourCC}"`);
}

// ── The measurement ──────────────────────────────────────────────────────────
// Returns { width, height, format } or throws Law2Error. Never guesses.
export function measureImage(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    throw new Law2Error("LAW 2 — the image buffer is empty or too short to be an image. Refusing what cannot be measured.");
  }
  try {
    if (buffer[0] === 0x89 && buffer.toString("ascii", 1, 4) === "PNG") return pngSize(buffer);
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return jpegSize(buffer);
    if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return webpSize(buffer);
  } catch (err) {
    throw new Law2Error(`LAW 2 — the image header could not be read (${err.message}). Refusing what cannot be measured.`);
  }
  throw new Law2Error("LAW 2 — unrecognised image format (not PNG, JPEG or WebP). Refusing what cannot be measured.");
}

// ── The gate ─────────────────────────────────────────────────────────────────
// Measures the actual bytes; throws Law2Error unless the ratio is exact 2:3
// portrait. The label names the illustration so the log and the alert say
// WHICH picture came back crooked.
export function assertLaw2(buffer, label = "illustration") {
  const m = measureImage(buffer);
  if (!isExact23(m.width, m.height)) {
    throw new Law2Error(
      `LAW 2 VIOLATION [${label}] — the image that actually came back measures ` +
      `${m.width}×${m.height} (${m.format}), which is not exact 2:3 portrait ` +
      `(expected ${LAW2_EXPECTED.width}×${LAW2_EXPECTED.height}). The illustration is REFUSED — ` +
      `a failed attempt, not a silent crop.`
    );
  }
  return m;
}

// ── The funnel — every image the model returns passes through here ──────────
// Moved from server.js (2026-12-16) so the proof can exercise the very
// function the pipeline runs. Behaviour before the gate is unchanged:
// b64_json is taken as-is, a url is fetched, anything else is null.
export async function normalizeImageToBase64(imageItem, label = "illustration") {
  if (!imageItem) return null;
  let buffer = null;
  if (imageItem?.b64_json) {
    buffer = Buffer.from(imageItem.b64_json, "base64");
  } else if (imageItem?.url) {
    const r = await fetch(imageItem.url);
    buffer = Buffer.from(await r.arrayBuffer());
  }
  if (!buffer || !buffer.length) return null;

  const m = assertLaw2(buffer, label); // throws on violation — the caller's retry machinery takes it from here
  const sizeNote = (m.width === LAW2_EXPECTED.width && m.height === LAW2_EXPECTED.height)
    ? ""
    : ` — ⚠️ exact 2:3 but NOT the requested ${LAW2_EXPECTED.width}×${LAW2_EXPECTED.height}; allowed through, worth a human look`;
  console.log(`law 2 [${label}]: measured ${m.width}×${m.height} ${m.format} — exact 2:3 ✓${sizeNote}`);
  return buffer.toString("base64");
}
