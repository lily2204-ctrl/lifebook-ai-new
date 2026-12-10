// Rate-limit handling for the image calls, in its own module for one reason:
// server.js cannot be imported by a test — importing it starts a listening
// server — and a test that re-types the rule tests a copy of the rule, not the
// rule. Same reason law1.js exists.
//
// A 429 is not a defect in the book. The prompt is fine; the account is simply
// being asked for more images per minute than it is allowed, and only waiting
// fixes it. Before 2026-12-07 it fell into the generic error branch of
// generatePageImageV2 — 3 tries at 2/4/6 s with Retry-After ignored — so
// raising the wave size could lose a page to a condition that needed patience.

export const RATE_LIMIT_MAX_ATTEMPTS = 6;

// Deliberately broad on the message as well as the status: the SDK surfaces
// 429s as an error object with .status, but a wrapped or re-thrown error can
// arrive with the text only. Erring towards "this is a rate limit" is safe
// here — the worst case is that a transient error waits longer than it needed
// to, and the page is still produced.
export const isRateLimit = (err) =>
  err?.status === 429 ||
  err?.response?.status === 429 ||
  /\b429\b|rate limit|rate_limit|too many requests/i.test(String(err?.message || ""));

// OpenAI answers a 429 with Retry-After (seconds) or Retry-After-Ms. Honour it
// when it is there — guessing a shorter wait just spends another attempt on the
// same refusal. Clamped at both ends so a missing, malformed or absurd header
// can neither hammer the API nor hang a book: never under 1 s, never over 90 s.
export const MIN_WAIT_MS = 1000;
export const MAX_WAIT_MS = 90000;

export function rateLimitWaitMs(err, attempt = 0) {
  const h = err?.headers;
  const get = (k) => (typeof h?.get === "function" ? h.get(k) : h?.[k]);
  const ms = Number(get("retry-after-ms"));
  const s  = Number(get("retry-after"));
  const fromHeader = Number.isFinite(ms) && ms > 0 ? ms
                   : Number.isFinite(s)  && s  > 0 ? s * 1000
                   : null;
  // No usable header: exponential, 4 s → 8 → 16 → 32 → 64, then clamped.
  const fallback = Math.min(4000 * 2 ** attempt, 64000);
  return Math.min(Math.max(fromHeader ?? fallback, MIN_WAIT_MS), MAX_WAIT_MS);
}
