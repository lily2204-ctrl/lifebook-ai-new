// Delivery immunity — owner mandate 2026-12-16 (group ד of the launch shell):
// a failure record that survives everything, and a safety net for the process.
//
// In its own module for the same reason spend.js and the law files are:
// server.js cannot be imported by a test — importing it starts a listening
// server — and a test that re-types the rule tests a copy of the rule, not
// the rule. tools/delivery-immunity-proof.mjs imports THIS file.
//
// Why a local FILE and not a database row: the failures this records include
// "the database is down". A record of that failure written to the database is
// a record that was never written. The file lives outside the repo (so no git
// operation can sweep it) and outside the process (so a crash cannot take it
// along). Appends are synchronous — an async write racing a dying process is
// a record that may or may not exist.
//
// recordFailure NEVER throws. It is called from inside catch blocks and alert
// paths; a recorder that can kill the thing it records is worse than none.
// But it is loud on its own failure — a recorder that silently stops
// recording is immunity that silently stopped existing.

import { appendFileSync, mkdirSync } from "fs";
import { homedir } from "os";
import path from "path";

// Overridable by env for the proof only — the proof must test an unwritable
// directory without touching the real record.
export const FAILURE_LOG_DIR =
  process.env.LIFEBOOK_FAILURE_LOG_DIR ||
  path.join(homedir(), "Documents", "lifebook-books", "failure-log");

// One JSON line per failure, one file per local calendar day (en-CA is the
// locale whose date format is YYYY-MM-DD — same convention as spend.js).
export function recordFailure(kind, payload = {}) {
  try {
    mkdirSync(FAILURE_LOG_DIR, { recursive: true });
    const day  = new Date().toLocaleDateString("en-CA");
    const file = path.join(FAILURE_LOG_DIR, `failures-${day}.jsonl`);
    appendFileSync(
      file,
      JSON.stringify({ time: new Date().toISOString(), kind, ...payload }) + "\n",
      "utf8"
    );
    return file;
  } catch (err) {
    console.error(
      `failsafe: the LOCAL failure record itself could not be written ` +
      `(${err.message}) — the log block near this line is all that remains of this failure`
    );
    return null;
  }
}

// The process safety net. Until now an unhandled rejection anywhere — a book
// mid-generation, a webhook, an email — printed Node's default warning and
// left no trace a human would find later; an uncaught exception killed the
// process with only whatever the terminal happened to show.
//
// unhandledRejection: loud log + local record, process STAYS UP. One broken
// promise in one book must not kill the server that nine other books and the
// payment webhook are running on.
//
// uncaughtException: loud log + local record, then exit(1) — Node's own
// documented rule: after an uncaught exception the process state is not
// trustworthy, and a server that keeps serving from a corrupt state is worse
// than a dead one. The record is written synchronously BEFORE the exit, so
// the crash always leaves a body behind.
export function installProcessSafetyNet() {
  process.on("unhandledRejection", (reason) => {
    const message = reason?.message || String(reason);
    const stack   = reason?.stack || null;
    console.error(
      `\n${"!".repeat(72)}\n` +
      `!!  UNHANDLED REJECTION — a promise failed and nothing caught it\n` +
      `!!  ${message}\n` +
      (stack ? stack.split("\n").slice(0, 6).map(l => `!!  ${l}`).join("\n") + "\n" : "") +
      `!!  The server stays up; the failure is recorded locally.\n` +
      `${"!".repeat(72)}\n`
    );
    recordFailure("unhandledRejection", { message, stack });
  });

  process.on("uncaughtException", (err, origin) => {
    const message = err?.message || String(err);
    console.error(
      `\n${"!".repeat(72)}\n` +
      `!!  UNCAUGHT EXCEPTION (${origin}) — the process is not trustworthy and will exit\n` +
      `!!  ${message}\n` +
      (err?.stack ? err.stack.split("\n").slice(0, 6).map(l => `!!  ${l}`).join("\n") + "\n" : "") +
      `${"!".repeat(72)}\n`
    );
    recordFailure("uncaughtException", { message, stack: err?.stack || null, origin });
    process.exit(1);
  });
}
