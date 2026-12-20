// Proof for group ד — delivery immunity (owner mandate 2026-12-16).
// Both directions, per the house rule: the bad case is blocked/recorded AND
// the legitimate case passes untouched.
//
// What is proved here:
//   failsafe.recordFailure — writes a parseable local record; never throws,
//     even into an unwritable directory (fails loud, not dead).
//   installProcessSafetyNet — a child process with an unhandled rejection
//     STAYS ALIVE and leaves a record; an uncaught exception leaves a record
//     and exits 1 (Node's own rule, now with a body).
//   GET /api/books/:id pre-payment shaping — unpaid: no customer email, no
//     story text beyond page 2, no illustration URLs beyond page 2, shapes
//     (lengths, title) preserved. Paid: everything untouched.
//
// The XSS fix is proved separately in the live browser (a crafted child name
// rendered on preview.html) — a DOM parser cannot be faked from node.
//
// Zero OpenAI calls. Zero emails. The DB is only READ, except one unpaid
// book temporarily flipped to paid and restored (same pattern as the email
// test), to prove direction 2 without depending on a paid book existing.
import { spawnSync } from "child_process";
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync } from "fs";
import { tmpdir, homedir } from "os";
import path from "path";
import { createClient } from "@supabase/supabase-js";
import { recordFailure, FAILURE_LOG_DIR } from "../failsafe.js";

// load .env
for (const line of readFileSync(new URL("../.env", import.meta.url), "utf8").split("\n")) {
  const m = line.match(/^([A-Z_]+)=("?)(.*)\2$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[3];
}

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
}

// ── 1. recordFailure: writes a parseable line ────────────────────────────────
// NOTE: this proof process was started WITHOUT LIFEBOOK_FAILURE_LOG_DIR, so
// FAILURE_LOG_DIR here is the real one; we only read our own marker back out.
const marker = `proof-${Date.now()}`;
const file = recordFailure("proof-event", { marker, note: "written by tools/delivery-immunity-proof.mjs" });
let line = null;
try {
  line = readFileSync(file, "utf8").trim().split("\n").map(l => JSON.parse(l)).find(r => r.marker === marker);
} catch {}
check("recordFailure writes a parseable JSONL record", !!line && line.kind === "proof-event", file || "no file");

// ── 2. recordFailure: unwritable directory → loud, not dead ─────────────────
const childUnwritable = spawnSync(process.execPath, ["-e", `
  import("${pathToUrl("../failsafe.js")}").then(({ recordFailure }) => {
    const r = recordFailure("x", {});
    console.log("RETURNED:" + r);
  });
`], { env: { ...process.env, LIFEBOOK_FAILURE_LOG_DIR: "/dev/null/impossible" }, encoding: "utf8" });
check("recordFailure into an unwritable dir returns null and does NOT throw",
  childUnwritable.status === 0 && childUnwritable.stdout.includes("RETURNED:null"),
  (childUnwritable.stderr || "").split("\n")[0]);

function pathToUrl(rel) {
  return new URL(rel, import.meta.url).href;
}

// ── 3. safety net: unhandled rejection → process STAYS ALIVE + record ───────
const netDir = mkdtempSync(path.join(tmpdir(), "failsafe-proof-"));
const rejScript = `
  import("${pathToUrl("../failsafe.js")}").then(({ installProcessSafetyNet }) => {
    installProcessSafetyNet();
    Promise.reject(new Error("proof: nobody catches me"));
    setTimeout(() => { console.log("STILL-ALIVE"); process.exit(0); }, 300);
  });
`;
const rej = spawnSync(process.execPath, ["-e", rejScript],
  { env: { ...process.env, LIFEBOOK_FAILURE_LOG_DIR: netDir }, encoding: "utf8", timeout: 10000 });
const netDay = new Date().toLocaleDateString("en-CA");
let netRecords = [];
try {
  netRecords = readFileSync(path.join(netDir, `failures-${netDay}.jsonl`), "utf8")
    .trim().split("\n").map(l => JSON.parse(l));
} catch {}
check("unhandledRejection: process stays alive (exit 0, STILL-ALIVE printed)",
  rej.status === 0 && rej.stdout.includes("STILL-ALIVE"));
check("unhandledRejection: loud !!!! block in stderr", (rej.stderr || "").includes("UNHANDLED REJECTION"));
check("unhandledRejection: local record written",
  netRecords.some(r => r.kind === "unhandledRejection" && r.message.includes("nobody catches me")));

// ── 4. safety net: uncaught exception → record + exit 1 ─────────────────────
const excScript = `
  import("${pathToUrl("../failsafe.js")}").then(({ installProcessSafetyNet }) => {
    installProcessSafetyNet();
    setTimeout(() => { throw new Error("proof: thrown outside any catch"); }, 50);
    setTimeout(() => { console.log("SHOULD-NEVER-PRINT"); }, 500);
  });
`;
const exc = spawnSync(process.execPath, ["-e", excScript],
  { env: { ...process.env, LIFEBOOK_FAILURE_LOG_DIR: netDir }, encoding: "utf8", timeout: 10000 });
try {
  netRecords = readFileSync(path.join(netDir, `failures-${netDay}.jsonl`), "utf8")
    .trim().split("\n").map(l => JSON.parse(l));
} catch {}
check("uncaughtException: process exits 1 and does not keep serving",
  exc.status === 1 && !exc.stdout.includes("SHOULD-NEVER-PRINT"));
check("uncaughtException: local record written before the exit",
  netRecords.some(r => r.kind === "uncaughtException" && r.message.includes("thrown outside any catch")));

// ── 5. pre-payment shaping on the live endpoint ──────────────────────────────
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data: candidates, error: qErr } = await db.from("books")
  .select("book_id, child_name, customer_email, purchase_unlocked, payment_status, generated_book, full_images")
  .not("generated_book", "is", null)
  .eq("purchase_unlocked", false)
  .neq("payment_status", "paid")
  .order("created_at", { ascending: false })
  .limit(30);
if (qErr || !candidates?.length) {
  check("found an unpaid book with a generated story", false, qErr?.message || "none found");
} else {
  // Prefer a book that actually HAS illustrations and an address — stripping
  // an empty list proves nothing (invisible counts measure nothing).
  const row = candidates.find(c =>
      (c.generated_book?.pages?.length || 0) > 2 &&
      (c.full_images || []).filter(Boolean).length > 2 &&
      c.customer_email)
    || candidates.find(c =>
      (c.generated_book?.pages?.length || 0) > 2 &&
      (c.full_images || []).filter(Boolean).length > 2)
    || candidates[0];
  const dbPages  = row.generated_book?.pages?.length || 0;
  const dbImages = (row.full_images || []).filter(Boolean).length;
  const res  = await fetch(`http://localhost:8080/api/books/${row.book_id}`);
  const body = await res.json();
  const b = body.book || {};
  const pages = b.generatedBook?.pages || [];
  check("unpaid: customerEmail is stripped", b.customerEmail === "",
    `db has ${row.customer_email ? "an address" : "no address"}, api returned "${b.customerEmail}"`);
  check("unpaid: page count preserved", pages.length === dbPages, `${pages.length}/${dbPages}`);
  check("unpaid: story text beyond the 2 preview pages is GONE",
    pages.slice(2).every(p => !p.text),
    `pages 3..${dbPages} carry no text`);
  check("unpaid: the 2 preview pages keep their text",
    dbPages < 1 || pages.slice(0, Math.min(2, dbPages)).every(p => typeof p.text === "string" && p.text.length > 0));
  check("unpaid: title survives (the preview's sales pitch)",
    typeof b.generatedBook?.title === "string" && b.generatedBook.title.length > 0, `"${b.generatedBook?.title}"`);
  check("unpaid: illustration URLs beyond the 2 preview pages are GONE",
    (b.fullImages || []).slice(2).every(u => u === null),
    `db had ${dbImages} image urls, api exposes at most 2`);
  check("unpaid: fullImages length preserved (readiness counters intact)",
    (b.fullImages || []).length === (row.full_images || []).length);

  // ── 6. direction 2: the same book, temporarily paid → everything back ─────
  const orig = { purchase_unlocked: row.purchase_unlocked };
  const up = await db.from("books").update({ purchase_unlocked: true }).eq("book_id", row.book_id);
  if (up.error) {
    check("direction 2: could flip the book to paid", false, up.error.message);
  } else {
    try {
      const res2  = await fetch(`http://localhost:8080/api/books/${row.book_id}`);
      const b2    = (await res2.json()).book || {};
      const pages2 = b2.generatedBook?.pages || [];
      check("paid: full story text present on every page",
        pages2.length === dbPages && pages2.every(p => typeof p.text === "string" && p.text.length > 0));
      check("paid: customerEmail present again",
        !row.customer_email || b2.customerEmail === row.customer_email);
      check("paid: all illustration URLs present",
        (b2.fullImages || []).filter(Boolean).length === dbImages);
    } finally {
      const back = await db.from("books").update(orig).eq("book_id", row.book_id);
      const { data: after } = await db.from("books").select("purchase_unlocked").eq("book_id", row.book_id).single();
      check("restore: book returned to unpaid exactly as found",
        !back.error && after?.purchase_unlocked === orig.purchase_unlocked);
    }
  }
}

// ── report ───────────────────────────────────────────────────────────────────
const passed = results.filter(r => r.ok).length;
const verdict = `${passed}/${results.length} PASS${passed === results.length ? "" : "  — FAILURES ABOVE"}`;
console.log(`\n${verdict}`);
const outDir = path.join(homedir(), "Documents", "lifebook-books", "delivery-immunity-proof");
mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
writeFileSync(path.join(outDir, `report-${stamp}.txt`),
  `delivery-immunity proof — ${new Date().toISOString()}\n\n` +
  results.map(r => `${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? `  (${r.detail})` : ""}`).join("\n") +
  `\n\n${verdict}\n`);
console.log(`report: ${outDir}/report-${stamp}.txt`);
process.exit(passed === results.length ? 0 : 1);
