// Both-direction proof for the law-2 gate (owner mandate 2026-12-16, group ג).
//
// Direction 1 — the bad case is BLOCKED: images whose actual pixels are not
// exact 2:3 portrait are refused with Law2Error, and so is anything that
// cannot be measured (truncated, garbage, unknown format). Proved on the very
// functions the pipeline runs — tools/law2-proof.mjs imports law2.js, which
// server.js imports too, so the rule proved here IS the rule that runs.
//
// Direction 2 — the legitimate case PASSES UNTOUCHED: a conforming 1024×1536
// image flows through normalizeImageToBase64 and comes out byte-identical.
//
// Zero cost: every test image is drawn locally with the `canvas` dependency
// (real PNG/JPEG encoder output, not hand-faked headers — except the WebP
// cases, which are hand-built headers because canvas does not emit WebP and
// the gate only reads headers). The url branch is proved against a local
// throwaway HTTP server. No OpenAI, no Supabase, no network beyond localhost.
//
// Run: node tools/law2-proof.mjs

import { createCanvas } from "canvas";
import http from "http";
import fs from "fs";
import os from "os";
import path from "path";
import {
  measureImage, assertLaw2, normalizeImageToBase64, isExact23, Law2Error, LAW2_EXPECTED,
} from "../law2.js";

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "✅ PASS" : "❌ FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function png(w, h) {
  const c = createCanvas(w, h);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#88aacc"; ctx.fillRect(0, 0, w, h);
  return c.toBuffer("image/png");
}
function jpeg(w, h) {
  const c = createCanvas(w, h);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#cc8866"; ctx.fillRect(0, 0, w, h);
  return c.toBuffer("image/jpeg", { quality: 0.9 });
}
// Hand-built WebP VP8X header — the gate reads only the header bytes.
function webpVP8X(w, h) {
  const buf = Buffer.alloc(30);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(22, 4);
  buf.write("WEBP", 8, "ascii");
  buf.write("VP8X", 12, "ascii");
  buf.writeUInt32LE(10, 16);
  buf.writeUIntLE(w - 1, 24, 3);
  buf.writeUIntLE(h - 1, 27, 3);
  return buf;
}

function expectRefused(name, fn) {
  try {
    const out = fn();
    check(name, false, `was NOT refused — returned ${JSON.stringify(out)}`);
  } catch (err) {
    check(name, err instanceof Law2Error, err instanceof Law2Error ? err.message.slice(0, 90) : `wrong error type: ${err.name} ${err.message}`);
  }
}
async function expectRefusedAsync(name, fn) {
  try {
    const out = await fn();
    check(name, false, `was NOT refused — returned ${out === null ? "null" : typeof out}`);
  } catch (err) {
    check(name, err instanceof Law2Error, err instanceof Law2Error ? err.message.slice(0, 90) : `wrong error type: ${err.name} ${err.message}`);
  }
}

console.log("law-2 proof — direction 1: the crooked image is refused\n");

expectRefused("PNG 1024×1024 (square) refused", () => assertLaw2(png(1024, 1024), "proof-square"));
expectRefused("JPEG 1536×1024 (landscape 3:2) refused", () => assertLaw2(jpeg(1536, 1024), "proof-landscape"));
expectRefused("PNG 1023×1536 (off by one, width) refused", () => assertLaw2(png(1023, 1536), "proof-off1w"));
expectRefused("JPEG 1024×1535 (off by one, height) refused", () => assertLaw2(jpeg(1024, 1535), "proof-off1h"));
expectRefused("WebP 1024×1024 (square) refused", () => assertLaw2(webpVP8X(1024, 1024), "proof-webp-square"));
expectRefused("truncated PNG (10 bytes) refused as unmeasurable", () => measureImage(png(1024, 1536).subarray(0, 10)));
expectRefused("random garbage (100KB) refused as unmeasurable", () => {
  const junk = Buffer.alloc(100 * 1024);
  for (let i = 0; i < junk.length; i++) junk[i] = (i * 73 + 11) % 251;
  return measureImage(junk);
});
expectRefused("empty buffer refused", () => measureImage(Buffer.alloc(0)));
await expectRefusedAsync("funnel: b64_json of a 1024×1024 PNG refused", () =>
  normalizeImageToBase64({ b64_json: png(1024, 1024).toString("base64") }, "proof-funnel-square"));

// The url branch — a throwaway localhost server hands back a square image.
const squareBytes = png(1024, 1024);
const goodJpegBytes = jpeg(1024, 1536);
const server = http.createServer((req, res) => {
  if (req.url === "/square.png") { res.writeHead(200, { "Content-Type": "image/png" }); res.end(squareBytes); }
  else if (req.url === "/good.jpg") { res.writeHead(200, { "Content-Type": "image/jpeg" }); res.end(goodJpegBytes); }
  else { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

await expectRefusedAsync("funnel: url returning a 1024×1024 PNG refused", () =>
  normalizeImageToBase64({ url: `${base}/square.png` }, "proof-funnel-url-square"));

console.log("\nlaw-2 proof — direction 2: the legal image passes untouched\n");

try {
  const m = assertLaw2(png(1024, 1536), "proof-good-png");
  check("PNG 1024×1536 passes", m.width === 1024 && m.height === 1536 && m.format === "png", `${m.width}×${m.height} ${m.format}`);
} catch (err) { check("PNG 1024×1536 passes", false, err.message); }

try {
  const m = assertLaw2(goodJpegBytes, "proof-good-jpeg");
  check("JPEG 1024×1536 passes", m.width === 1024 && m.height === 1536 && m.format === "jpeg", `${m.width}×${m.height} ${m.format}`);
} catch (err) { check("JPEG 1024×1536 passes", false, err.message); }

try {
  const m = assertLaw2(webpVP8X(1024, 1536), "proof-good-webp");
  check("WebP 1024×1536 passes", m.width === 1024 && m.height === 1536 && m.format === "webp", `${m.width}×${m.height} ${m.format}`);
} catch (err) { check("WebP 1024×1536 passes", false, err.message); }

try {
  const good = png(1024, 1536);
  const out = await normalizeImageToBase64({ b64_json: good.toString("base64") }, "proof-funnel-good");
  check("funnel: b64_json of 1024×1536 PNG returns byte-identical base64", out === good.toString("base64"));
} catch (err) { check("funnel: b64_json of 1024×1536 PNG returns byte-identical base64", false, err.message); }

try {
  const out = await normalizeImageToBase64({ url: `${base}/good.jpg` }, "proof-funnel-url-good");
  check("funnel: url of 1024×1536 JPEG returns byte-identical base64", out === goodJpegBytes.toString("base64"));
} catch (err) { check("funnel: url of 1024×1536 JPEG returns byte-identical base64", false, err.message); }

try {
  const m = assertLaw2(png(512, 768), "proof-small-23");
  check("PNG 512×768 — exact 2:3 at the wrong size is allowed through (logged loudly, not blocked: gates block only on certainty)",
    m.width === 512 && m.height === 768);
} catch (err) { check("PNG 512×768 — exact 2:3 at the wrong size is allowed through", false, err.message); }

check("funnel: null item stays null", (await normalizeImageToBase64(null, "proof-null")) === null);
check("funnel: empty item {} stays null", (await normalizeImageToBase64({}, "proof-empty")) === null);
check("isExact23 sanity", isExact23(1024, 1536) && !isExact23(1536, 1024) && !isExact23(1024, 1024) && !isExact23(0, 0));
check("expected size constant sanity", LAW2_EXPECTED.width === 1024 && LAW2_EXPECTED.height === 1536);

server.close();

// ── Verdict + report file ────────────────────────────────────────────────────
const passed = results.filter(r => r.ok).length;
const failed = results.length - passed;
const verdict = failed === 0 ? "ALL CHECKS PASSED" : `${failed} CHECK(S) FAILED`;
console.log(`\n${"═".repeat(60)}\nlaw-2 proof: ${passed}/${results.length} — ${verdict}\n${"═".repeat(60)}`);

const reportDir = path.join(os.homedir(), "Documents", "lifebook-books", "law2-proof");
fs.mkdirSync(reportDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const reportPath = path.join(reportDir, `report-${stamp}.txt`);
fs.writeFileSync(reportPath, [
  `law-2 proof — ${new Date().toString()}`,
  `verdict: ${passed}/${results.length} — ${verdict}`,
  "",
  ...results.map(r => `${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? ` — ${r.detail}` : ""}`),
  "",
].join("\n"));
console.log(`report: ${reportPath}`);

process.exit(failed === 0 ? 0 : 1);
