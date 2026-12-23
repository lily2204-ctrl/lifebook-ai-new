// savewrite.js — the retry rule for Supabase writes in the image-save phase.
//
// Why this exists (book 7f46cbdb, 2026-12-23): every gate passed, three
// illustrations were drawn and measured exact 2:3 — and the book died anyway,
// because a momentary network blip hit two consecutive fetches in the SAVE
// path. The Storage upload had its base64 fallback (designed), but the DB row
// update that followed threw "TypeError: fetch failed" with no wrapper, and a
// finished image was lost to a condition that needed one second of patience.
//
// The rule (owner order 2026-12-23): every Supabase write in the image-save
// phase — the Storage upload AND the book-row update — gets 3 attempts with a
// growing wait before it is allowed to fail. Failure after 3 attempts is the
// EXISTING loud failure (the throw propagates to the pipeline's catch, the
// failsafe records it, the owner is alerted) — never a new silent path, never
// an unhandled crash on the first blip.
//
// In its own module for the standing reason: server.js cannot be imported by a
// test — importing it starts a listening server — and a proof that re-types a
// rule proves a copy. tools/save-immunity-proof.mjs imports THIS file.
//
// Deliberately NOT here: retries for the image-generation calls themselves
// (generatePageImageWithRetry and ratelimit.js own that ground) and retries for
// reads. This module is about one thing — a finished image must not be lost
// because the save needed a second try.

export const SAVE_WRITE_ATTEMPTS = 3;

// Growing wait between attempts: 1 s after the first failure, 3 s after the
// second. Total worst-case delay before the loud stop is ~4 s — a book must
// still finish in minutes, so patience is bounded.
export function saveWriteWaitMs(attempt) {
  return attempt <= 1 ? 1000 : 3000;
}

// Run a Supabase write with the retry rule. `fn` is the write itself (returns
// a promise). On success the value passes through untouched. On failure the
// attempt is logged, the wait grows, and only after SAVE_WRITE_ATTEMPTS
// failures does the LAST error propagate — to whatever loud path the caller
// already has. The wrapper never swallows a persistent failure and never
// invents a fallback: fallbacks (base64 instead of Storage) stay where they
// are today, in the caller, and now trigger only after the retries are spent.
export async function withSaveRetry(label, fn, opts = {}) {
  const attempts = opts.attempts ?? SAVE_WRITE_ATTEMPTS;
  const waitMs   = opts.waitMs   ?? saveWriteWaitMs;
  const sleep    = opts.sleep    ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const log      = opts.log      ?? ((msg) => console.warn(msg));
  let lastErr;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < attempts) {
        const wait = waitMs(attempt);
        log(`save-write [${label}]: attempt ${attempt}/${attempts} failed — ${err?.message || err} — retrying in ${wait}ms`);
        await sleep(wait);
      } else {
        log(`save-write [${label}]: attempt ${attempt}/${attempts} failed — ${err?.message || err} — giving up, the loud path takes it from here`);
      }
    }
  }
  throw lastErr;
}
