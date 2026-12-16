// Daily spend protection — owner mandate 2026-12-16 (group ב of the launch
// shell): a daily call limit + a daily dollar cap, an alert to the owner when
// a threshold is crossed, and a HARD STOP beyond the cap.
//
// In its own module for the same reason ratelimit.js and the law files are:
// server.js cannot be imported by a test — importing it starts a listening
// server — and a test that re-types the rule tests a copy of the rule, not
// the rule. tools/spend-proof.mjs imports THIS file.
//
// The ledger lives in the database (table `spend_events`), not in memory,
// because a cap that resets on every server restart is not a cap. Every
// OpenAI call appends one row; the gate sums the current day before any
// money-adjacent call is allowed to leave the process.
//
// What the two numbers mean:
//   - the CALL limit counts every OpenAI call of any kind. It is the guard
//     against runaway loops — a bug that retries forever is stopped by count
//     even when each call is cheap.
//   - the DOLLAR cap counts measured money. Image calls are the measured
//     spend ($0.055 each — see MEASURED_IMAGE_COST). Text calls are real but
//     small and have no measured per-call price recorded in this repo, so
//     they are recorded with dollars=0 and guarded by the call limit instead.
//     Writing a guessed price into the ledger would make the ledger a guess.
//
// The gate FAILS CLOSED: if the ledger cannot be read, nothing is spent.
// A process that cannot see how much it has spent today must not spend more.

export class SpendCapError extends Error {
  constructor(message) {
    super(message);
    this.name = "SpendCapError";
    this.spendCap = true;
  }
}

// Measured 2026-12-02 across three pilot runs (pilot-26, pilot-styles,
// pilot-3), from the usage object the API returns: $0.050–0.055 per
// 1024×1536 images.edit call. The upper bound is recorded so the cap errs
// toward stopping early, never toward overspending.
export const MEASURED_IMAGE_COST = 0.055;

// Defaults sized for private local use: ~25–40 calls per book including
// retries, ≈$0.70 of image spend per full book. 300 calls / $10 is roughly
// a dozen books in one day — far above normal use, low enough that a
// runaway loop dies the same day it is born. Overridable per run by env.
export const SPEND_DAILY_CALL_LIMIT = parseInt(process.env.SPEND_DAILY_CALL_LIMIT || "300", 10);
export const SPEND_DAILY_DOLLAR_CAP = parseFloat(process.env.SPEND_DAILY_DOLLAR_CAP || "10");

// The alert threshold: crossing 80% of either limit alerts the owner ONCE
// (per day, per process); crossing 100% alerts again and hard-stops.
export const SPEND_WARN_FRACTION = 0.8;

let db = null;      // the Supabase client, handed in by server.js
let onAlert = null; // async (level "warn"|"cap", snapshot) — the owner alert

export function initSpend(supabaseClient, alertFn) {
  db = supabaseClient;
  onAlert = alertFn || null;
}

// The ledger day is the LOCAL calendar day of the machine the engine runs on
// (the owner's day, not UTC's) — "today's spend" must mean what she means by
// today. en-CA is the locale whose date format is YYYY-MM-DD.
export function spendDay(now = new Date()) {
  return now.toLocaleDateString("en-CA");
}

// Sum of the day's ledger. Rows per day are few (tens), so the sum is done
// here rather than asking PostgREST for aggregates it may not allow.
export async function getDaySpend(day = spendDay()) {
  if (!db) throw new SpendCapError("spend gate NOT INITIALISED — initSpend() was never called. Refusing to spend blind.");
  const { data, error } = await db.from("spend_events").select("calls, dollars").eq("day", day);
  if (error) {
    // Fail closed, loudly. No ledger read → no spend.
    throw new SpendCapError(`spend gate UNAVAILABLE — could not read today's ledger (${error.message}). Refusing to spend blind.`);
  }
  let calls = 0, dollars = 0;
  for (const row of data || []) {
    calls   += Number(row.calls)   || 0;
    dollars += Number(row.dollars) || 0;
  }
  return { calls, dollars: Math.round(dollars * 10000) / 10000 };
}

// One alert per day per level, per process. A restart may re-alert — that is
// acceptable: the failure mode to avoid is silence, not a second email.
const alerted = new Set();
export function _resetAlertMemory() { alerted.clear(); } // for the proof only

async function fireAlertOnce(level, snapshot) {
  const key = `${snapshot.day}:${level}`;
  if (alerted.has(key)) return false;
  alerted.add(key);
  if (onAlert) {
    try { await onAlert(level, snapshot); }
    catch (err) { console.error(`spend gate: the ${level} alert itself failed — ${err.message}`); }
  }
  return true;
}

// The gate. Called before EVERY OpenAI call leaves the process. Throws
// SpendCapError at/over either limit; fires the 80% warning once on the way.
export async function assertSpendAllowed(kind, day = spendDay()) {
  const { calls, dollars } = await getDaySpend(day);
  const snapshot = {
    day, kind, calls, dollars,
    callLimit: SPEND_DAILY_CALL_LIMIT,
    dollarCap: SPEND_DAILY_DOLLAR_CAP,
  };
  if (calls >= SPEND_DAILY_CALL_LIMIT || dollars >= SPEND_DAILY_DOLLAR_CAP) {
    await fireAlertOnce("cap", snapshot);
    throw new SpendCapError(
      `DAILY SPEND CAP — hard stop. Today (${day}): ${calls}/${SPEND_DAILY_CALL_LIMIT} calls, ` +
      `$${dollars.toFixed(2)}/$${SPEND_DAILY_DOLLAR_CAP.toFixed(2)}. ` +
      `The ${kind} call was refused before it reached OpenAI. ` +
      `The limits reset at local midnight; raise SPEND_DAILY_CALL_LIMIT / SPEND_DAILY_DOLLAR_CAP deliberately if today needs more.`
    );
  }
  if (calls >= SPEND_WARN_FRACTION * SPEND_DAILY_CALL_LIMIT ||
      dollars >= SPEND_WARN_FRACTION * SPEND_DAILY_DOLLAR_CAP) {
    await fireAlertOnce("warn", snapshot);
  }
  return snapshot;
}

// Append one event to the ledger. NEVER throws — a ledger write failure must
// not kill a book that is mid-generation — but it is loud, because a ledger
// that silently stops recording is a cap that silently stops existing.
export async function recordSpend(kind, { bookId = null, calls = 1, dollars = 0, day } = {}) {
  try {
    if (!db) throw new Error("initSpend() was never called");
    const { error } = await db.from("spend_events").insert({
      day: day || spendDay(),
      book_id: bookId,
      kind,
      calls,
      dollars,
    });
    if (error) throw error;
  } catch (err) {
    console.error(
      `\n${"!".repeat(72)}\n` +
      `!!  SPEND LEDGER WRITE FAILED — a ${kind} call HAPPENED and was NOT recorded\n` +
      `!!  ${err.message}\n` +
      `!!  Today's cap is now counting less than was actually spent.\n` +
      `${"!".repeat(72)}\n`
    );
  }
}

// Proof cleanup helper — deletes every event of an isolated proof day.
// Exported for tools/spend-proof.mjs only; nothing in server.js calls it.
export async function _deleteDay(day) {
  const { error } = await db.from("spend_events").delete().eq("day", day);
  if (error) throw error;
}
