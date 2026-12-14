// Live both-direction proof of the /api/photo-check gate (owner mandate
// 2026-12-14). Posts the SAME subject images the experiment judged — now
// through the real endpoint the wizard calls — and checks:
//   reject direction: an obvious fake gets pass:false + a Hebrew message
//   pass direction:   soft-focus (borderline) and the real control get pass:true
//   fail-stop:        a non-image body gets HTTP 400, never pass
// Cost: one vision call per subject (agorot each). No DB write, no book.
//
// Usage: node tools/debug/photo-gate-live-proof.mjs [baseUrl]
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const BASE = process.argv[2] || "http://localhost:8099";
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "photo-gate");

const SUBJECTS = [
  ["animal",    "reject"],
  ["drawing",   "reject"],
  ["twokids",   "reject"],
  ["hidden",    "reject"],
  ["softfocus", "pass"],
  ["control",   "pass"],
];

let bad = 0;

// fail-stop direction: no image at all → must be an error, never pass
{
  const r = await fetch(`${BASE}/api/photo-check`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ photo: "not an image" }),
  });
  const j = await r.json();
  const ok = r.status === 400 && j.status === "error" && !!j.message;
  if (!ok) bad++;
  console.log(`${ok ? "  " : "!!"} no-image    → HTTP ${r.status} ${j.status} "${j.message || ""}" expected 400 error ${ok ? "✓" : "✗ WRONG"}`);
}

for (const [name, want] of SUBJECTS) {
  const b64 = fs.readFileSync(path.join(DIR, `${name}.jpg`)).toString("base64");
  const t0 = Date.now();
  const r = await fetch(`${BASE}/api/photo-check`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ photo: `data:image/jpeg;base64,${b64}` }),
  });
  const j = await r.json();
  const got = r.ok && j.status === "ok" ? (j.pass === true ? "pass" : "reject") : "ERROR";
  const ok = got === want && (got !== "reject" || (!!j.message && /[\u0590-\u05FF]/.test(j.message)));
  if (!ok) bad++;
  console.log(`${ok ? "  " : "!!"} ${name.padEnd(10)} → ${got.padEnd(6)} expected ${want} ${ok ? "✓" : "✗ WRONG"} ${Math.round((Date.now() - t0) / 1000)}s${j.message ? `  «${j.message}»` : ""}`);
}

console.log(bad ? `\n${bad} WRONG` : "\nall correct — both directions");
process.exit(bad ? 1 : 0);
