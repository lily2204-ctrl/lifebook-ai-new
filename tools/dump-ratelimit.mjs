#!/usr/bin/env node
// Proves the 429 rule in BOTH directions — it must fire on a real rate limit
// and must stay silent on everything else. A gate that only ever fires is as
// useless as one that never does; a wait that ignores the server's own
// Retry-After spends an attempt on a refusal it was told the length of.
//
// Read-only: no AI call, no DB write, nothing paid.
// Usage: node tools/dump-ratelimit.mjs

import { isRateLimit, rateLimitWaitMs, MIN_WAIT_MS, MAX_WAIT_MS, RATE_LIMIT_MAX_ATTEMPTS }
  from '../ratelimit.js';

// The shapes a 429 actually arrives in from the OpenAI SDK, plus the wrapped
// and re-thrown shapes where only the text survives.
const MUST_FIRE = [
  ['status 429, no body',            { status: 429, message: 'Too Many Requests' }],
  ['status on .response',            { response: { status: 429 }, message: 'boom' }],
  ['text only — "Rate limit"',       { message: 'Rate limit reached for images per min' }],
  ['text only — snake_case code',    { message: 'error code: rate_limit_exceeded' }],
  ['text only — bare 429',           { message: 'Request failed with status code 429' }],
];

// Everything the image path can legitimately throw that is NOT a rate limit.
// If any of these were read as a 429 the page would sit and wait instead of
// retrying or failing — the exact confusion this test exists to prevent.
const MUST_STAY_SILENT = [
  ['the safety refusal',             { status: 400, message: 'Your request was rejected as a result of our safety system' }],
  ['content policy',                 { status: 400, message: 'content_policy_violation' }],
  ['server error',                   { status: 500, message: 'Internal server error' }],
  ['gateway',                        { status: 502, message: 'Bad gateway' }],
  ['socket timeout',                 { message: 'Connect Timeout Error' }],
  ['bad api key',                    { status: 401, message: 'Incorrect API key provided' }],
  ['nothing at all',                 undefined],
  // Named because it is the trap: the word "limit" alone is not a rate limit.
  ['"limit" without "rate"',         { status: 400, message: 'string too long: maximum limit is 32000 characters' }],
];

const WAITS = [
  ['Retry-After-Ms wins',            { headers: { 'retry-after-ms': '7500', 'retry-after': '60' } }, 0, 7500],
  ['Retry-After seconds',            { headers: { 'retry-after': '20' } },                           0, 20000],
  ['Headers object with .get()',     { headers: new Map([['retry-after', '12']]) },                  0, 12000],
  ['no header → attempt 0',          { headers: {} },                                                0, 4000],
  ['no header → attempt 3',          { headers: {} },                                                3, 32000],
  ['no header → attempt 9, capped',  { headers: {} },                                                9, 64000],
  ['absurd header is clamped',       { headers: { 'retry-after': '86400' } },                        0, MAX_WAIT_MS],
  ['zero header ignored → fallback', { headers: { 'retry-after': '0' } },                            0, 4000],
  ['junk header ignored → fallback', { headers: { 'retry-after': 'soon' } },                         1, 8000],
  ['tiny header raised to floor',    { headers: { 'retry-after-ms': '5' } },                         0, MIN_WAIT_MS],
];

let bad = 0;
const line = (ok, label, detail) => {
  console.log(`${ok ? '  ✓' : '  ✗'} ${label.padEnd(30)} ${detail}`);
  if (!ok) bad++;
};

console.log('1. חייב לזהות חסימת קצב');
for (const [label, err] of MUST_FIRE) line(isRateLimit(err) === true, label, isRateLimit(err));

console.log('\n2. אסור לזהות חסימת קצב (אחרת העמוד ימתין לשווא במקום לנסות שוב או ליפול)');
for (const [label, err] of MUST_STAY_SILENT) line(isRateLimit(err) === false, label, isRateLimit(err));

console.log('\n3. אורך ההמתנה');
for (const [label, err, attempt, want] of WAITS) {
  const got = rateLimitWaitMs(err, attempt);
  line(got === want, label, `קיבל ${got}ms, ציפי ל-${want}ms`);
}

// The worst case a throttled book can now sit for, stated as a number rather
// than left to be discovered in a log at 1am.
let worst = 0;
for (let a = 0; a < RATE_LIMIT_MAX_ATTEMPTS; a++) worst += rateLimitWaitMs({ headers: {} }, a);
console.log(`\nתקרת ההמתנה לאיור אחד שנחסם ללא כותרת Retry-After: ${
  RATE_LIMIT_MAX_ATTEMPTS} המתנות, ${Math.round(worst/1000)} שניות בסך הכול, ואחריהן העמוד נופל.`);
console.log('זה לפני סבב ההשלמה הסדרתי (STEP 4c), שנותן לעמוד חסר הזדמנות נוספת.');

console.log(`\nמה הבדיקה הזאת לא מוכיחה: שהחשבון אכן נחסם בגלים של 6. אין דרך לדעת`);
console.log('את מגבלת הקצב בלי לקרוא לשרת; מה שנבדק כאן הוא שאם ייחסם — הוא ימתין.');

console.log(bad === 0
  ? `\n✓ כל ${MUST_FIRE.length + MUST_STAY_SILENT.length + WAITS.length} המקרים נכונים`
  : `\n✗ ${bad} מקרים שגויים`);
process.exit(bad === 0 ? 0 : 1);
