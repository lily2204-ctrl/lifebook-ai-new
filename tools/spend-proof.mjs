#!/usr/bin/env node
/**
 * Group ב — spend cap + generate-full idempotency: the both-direction proof
 * (owner mandate 2026-12-16).
 *
 * Phase "unit" — the gate itself, by importing spend.js (the same file
 * server.js runs — a proof of a re-typed copy proves nothing):
 *   · empty day → allowed, counts read back as 0/0
 *   · recorded calls and dollars SUM correctly (visible counts, not presence)
 *   · 80% of a limit → the warn alert fires EXACTLY once, nothing is blocked
 *   · the call limit reached → SpendCapError + the cap alert, hard stop
 *   · the dollar cap reached → SpendCapError, independently of the call count
 *   · an unreadable ledger → the gate FAILS CLOSED (refuses, never passes)
 *   · the other direction, throughout: under the limits everything passes
 *
 * Phase "server" — the engine end-to-end, on a spawned server:
 *   · two IDENTICAL parallel generate-full calls → ONE run starts, the
 *     duplicate is ignored (counted in the server's own log lines)
 *   · a DIFFERENT book in the same parallel burst → its run STARTS (the lock
 *     is per-book — a legitimate second creation passes)
 *   · the day's ledger is read before and after: the whole phase spends $0.00
 *     and 0 calls, measured, not asserted
 *   · a server with SPEND_DAILY_CALL_LIMIT=0 answers generate-full with 429
 *     at the door (the hard stop), vs 200 on the normal server (the open door)
 *
 * Costs nothing: the unit phase writes to ledger days that cannot exist
 * ("proof-..."), deleted at the end; the server phase uses seeded books whose
 * every illustration slot is already filled and whose photo is absent, so the
 * run skips the writer, draws nothing, and stops loudly — zero OpenAI calls,
 * proved by the ledger delta. Test rows are deleted at the end.
 *
 * PREREQUISITE: the spend_events table must exist (SQL in the owner report).
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT  = path.join(os.homedir(), 'Documents', 'lifebook-books', 'spend-proof');

// server.js has no dotenv — the preview runner loads .env for it. This tool
// does the same so the spawned server and the tool see one environment.
function loadEnv() {
  const txt = fs.readFileSync(path.join(ROOT, '.env'), 'utf8');
  const env = {};
  for (const line of txt.split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2];
  }
  return env;
}
const ENV  = loadEnv();
const supa = createClient(ENV.SUPABASE_URL, ENV.SUPABASE_SERVICE_ROLE_KEY);

const results = [];
function check(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log(`  ${pass ? '✔' : '✘'} ${name}${detail ? ` — ${detail}` : ''}`);
  return pass;
}

// ─── Phase 1: the gate, unit level ───────────────────────────────────────────
async function phaseUnit() {
  console.log('\nשלב 1 — השער עצמו (ייבוא spend.js, מגבלות קטנות לצורך ההוכחה):');
  // Limits are read at import time, so they are set BEFORE the dynamic import.
  process.env.SPEND_DAILY_CALL_LIMIT = '10';
  process.env.SPEND_DAILY_DOLLAR_CAP = '1';
  const spend = await import(path.join(ROOT, 'spend.js'));

  const alerts = [];
  spend.initSpend(supa, async (level, s) => { alerts.push({ level, day: s.day }); });

  const stamp = crypto.randomUUID().slice(0, 8);
  const dayA = `proof-${stamp}-a`;   // call-limit day
  const dayB = `proof-${stamp}-b`;   // dollar-cap day

  try {
    // Empty day — the open-door direction.
    const s0 = await spend.assertSpendAllowed('text', dayA);
    check('יום ריק → מותר, והמונים נקראים 0/0', s0.calls === 0 && s0.dollars === 0,
      `calls=${s0.calls} dollars=${s0.dollars}`);

    // Counts are summed, not merely present.
    for (let i = 0; i < 2; i++) await spend.recordSpend('text',  { day: dayA });
    for (let i = 0; i < 3; i++) await spend.recordSpend('image', { day: dayA, dollars: spend.MEASURED_IMAGE_COST });
    const sum = await spend.getDaySpend(dayA);
    check('5 רישומים → calls=5, dollars=0.165 (סכום, לא נוכחות)',
      sum.calls === 5 && Math.abs(sum.dollars - 0.165) < 1e-9,
      `calls=${sum.calls} dollars=${sum.dollars}`);

    const s1 = await spend.assertSpendAllowed('text', dayA);
    check('מתחת למגבלות → עדיין מותר, אפס התראות', !!s1 && alerts.length === 0, `alerts=${alerts.length}`);

    // 80% of the call limit → ONE warn, nothing blocked.
    for (let i = 0; i < 3; i++) await spend.recordSpend('text', { day: dayA }); // total 8 of 10
    await spend.assertSpendAllowed('text', dayA);
    check('80% ממגבלת הקריאות → התראת אזהרה, בלי חסימה',
      alerts.length === 1 && alerts[0].level === 'warn', `alerts=${JSON.stringify(alerts)}`);
    await spend.assertSpendAllowed('text', dayA);
    check('קריאה נוספת באותו יום → האזהרה לא נורית פעמיים', alerts.length === 1, `alerts=${alerts.length}`);

    // The call limit itself → hard stop + cap alert.
    for (let i = 0; i < 2; i++) await spend.recordSpend('text', { day: dayA }); // total 10 of 10
    let threw = null;
    try { await spend.assertSpendAllowed('image', dayA); } catch (e) { threw = e; }
    check('מגבלת הקריאות נגעה → SpendCapError (עצירה קשה)',
      threw?.name === 'SpendCapError', threw ? threw.message.slice(0, 80) : 'לא נזרקה שגיאה');
    check('ההתראה הקשה נורתה פעם אחת',
      alerts.filter(a => a.level === 'cap').length === 1, `alerts=${JSON.stringify(alerts)}`);

    // The dollar cap, independently (2 calls only — far under the call limit).
    await spend.recordSpend('image', { day: dayB, dollars: 0.85 });
    await spend.assertSpendAllowed('image', dayB);
    check('80% מתקרת הדולרים → אזהרה (יום נפרד, 1 קריאה בלבד)',
      alerts.filter(a => a.level === 'warn' && a.day === dayB).length === 1, `alerts=${JSON.stringify(alerts)}`);
    await spend.recordSpend('image', { day: dayB, dollars: 0.2 }); // total $1.05 ≥ $1
    let threwB = null;
    try { await spend.assertSpendAllowed('image', dayB); } catch (e) { threwB = e; }
    check('תקרת הדולרים נחצתה → עצירה קשה גם כשמונה הקריאות נמוך',
      threwB?.name === 'SpendCapError', threwB ? threwB.message.slice(0, 80) : 'לא נזרקה שגיאה');

    // Fail closed: an unreadable ledger must refuse, never pass.
    spend.initSpend({ from: () => ({ select: () => ({ eq: async () => ({ data: null, error: { message: 'proof: ledger down' } }) }) }) }, null);
    let threwC = null;
    try { await spend.assertSpendAllowed('image', dayA); } catch (e) { threwC = e; }
    check('יומן לא קריא → סירוב (fail closed), לא מעבר שקט',
      threwC?.name === 'SpendCapError' && /UNAVAILABLE/.test(threwC.message),
      threwC ? threwC.message.slice(0, 70) : 'לא נזרקה שגיאה');
    spend.initSpend(supa, null); // restore for cleanup
  } finally {
    await spend._deleteDay(dayA).catch(e => console.warn(`  (ניקוי ${dayA}: ${e.message})`));
    await spend._deleteDay(dayB).catch(e => console.warn(`  (ניקוי ${dayB}: ${e.message})`));
    const a = await spend.getDaySpend(dayA), b = await spend.getDaySpend(dayB);
    check('ניקוי: ימי ההוכחה נמחקו מהיומן', a.calls === 0 && b.calls === 0, `a=${a.calls} b=${b.calls}`);
  }
}

// ─── Phase 2: the engine end-to-end ──────────────────────────────────────────
const PORT = 8099;
function startServer(extraEnv = {}) {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, ...ENV, PORT: String(PORT), ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', d => { log += d; });
  child.stderr.on('data', d => { log += d; });
  return { child, getLog: () => log };
}

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://localhost:${PORT}/api/public-config`);
      if (r.ok) return;
    } catch {}
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error('השרת לא עלה תוך 30 שניות');
}

async function insertSeededBook(label) {
  const bookId = crypto.randomUUID();
  const { error } = await supa.from('books').insert({
    book_id: bookId,
    child_name: `הוכחת-תקרה ${label}`,
    child_age: '3', child_gender: 'בן', language: 'he',
    story_idea: 'שורת בדיקה — אינה נשלחת לשום מודל',
    customer_email: '',                 // no address → email helpers return silently
    payment_status: 'pending', purchase_unlocked: false,
    // Every slot filled + NO photo: the run skips the writer (story present),
    // has nothing to draw, and stops loudly at the missing-photo check —
    // zero OpenAI calls, which the ledger delta below MEASURES.
    cover_image: 'SEED-PENDING',
    full_images: Array.from({ length: 12 }, () => 'SEED-PENDING'),
    generated_book: { title: 'ספר בדיקה', pages: Array.from({ length: 12 }, (_, i) => ({ pageNumber: i + 1, text: 'בדיקה', imagePrompt: 'test' })) },
  });
  if (error) throw new Error(`test insert failed: ${error.message}`);
  return bookId;
}

async function generateFull(bookId) {
  const res = await fetch(`http://localhost:${PORT}/api/books/${bookId}/generate-full`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  let json; try { json = await res.json(); } catch { json = {}; }
  return { status: res.status, json };
}

const countLines = (log, needle) => log.split('\n').filter(l => l.includes(needle)).length;

async function phaseServer() {
  console.log('\nשלב 2 — המנוע מקצה לקצה (שרת מוזנק על פורט 8099):');

  // The ledger before — the money half of the verdict is a measured delta.
  const spend = await import(path.join(ROOT, 'spend.js'));
  spend.initSpend(supa, null);
  const today  = spend.spendDay();
  const before = await spend.getDaySpend(today);

  const srv = startServer();
  let bookA = null, bookB = null;
  try {
    await waitForServer();
    bookA = await insertSeededBook('א');
    bookB = await insertSeededBook('ב');
    console.log(`  ספרי בדיקה: A=${bookA.slice(0, 8)} B=${bookB.slice(0, 8)}`);

    // One parallel burst: A, A again (the identical duplicate), and B (the
    // different child). The lock is judged from the server's own log — the
    // HTTP answer is immediate by design and can only see a lock already held.
    const [r1, r2, r3] = await Promise.all([generateFull(bookA), generateFull(bookA), generateFull(bookB)]);
    check('שלוש הקריאות נענו 200 (התשובה מיידית תמיד)',
      r1.status === 200 && r2.status === 200 && r3.status === 200,
      `status=${r1.status}/${r2.status}/${r3.status}`);

    await new Promise(r => setTimeout(r, 8000)); // let the runs start and stop
    const log = srv.getLog();
    const startsA = countLines(log, `[${bookA}]: START`);
    const dupA    = countLines(log, `[${bookA}]: DUPLICATE IGNORED`);
    const startsB = countLines(log, `[${bookB}]: START`);
    const dupB    = countLines(log, `[${bookB}]: DUPLICATE IGNORED`);
    check('שתי קריאות זהות לספר א → ריצה אחת התחילה', startsA === 1, `starts=${startsA}`);
    check('הקריאה הכפולה לספר א → זוהתה ונבלמה', dupA === 1, `duplicates=${dupA}`);
    check('ספר ב (ילד אחר) באותו רגע → הריצה שלו התחילה (הכיוון השני)',
      startsB === 1 && dupB === 0, `starts=${startsB} duplicates=${dupB}`);

    // The money verdict: the whole burst spent nothing, measured off the ledger.
    const after = await spend.getDaySpend(today);
    check('היומן: אפס קריאות OpenAI ואפס דולרים בכל השלב',
      after.calls === before.calls && after.dollars === before.dollars,
      `calls ${before.calls}→${after.calls}, dollars ${before.dollars}→${after.dollars}`);

    // One book, not two: the row holds exactly what it held — nothing was
    // drawn twice, nothing overwritten.
    const { data: rowA, error: readErr } = await supa.from('books')
      .select('full_images, cover_image, generated_book').eq('book_id', bookA).single();
    if (readErr) throw readErr;
    const intact = rowA.cover_image === 'SEED-PENDING' &&
      (rowA.full_images || []).length === 12 &&
      rowA.full_images.every(x => x === 'SEED-PENDING') &&
      rowA.generated_book?.pages?.length === 12;
    check('קריאת DB: ספר א נשאר ספר אחד — 13 המשבצות כפי שנזרעו', intact,
      `cover=${rowA.cover_image} pages=${rowA.generated_book?.pages?.length} slots=${(rowA.full_images || []).filter(x => x === 'SEED-PENDING').length}/12`);
  } finally {
    srv.child.kill();
  }

  // The hard stop at the door: a capped server answers 429 before any run starts.
  console.log('  מזניקים שרת שני עם SPEND_DAILY_CALL_LIMIT=0 (יום "חצוי" מלאכותית):');
  const capped = startServer({ SPEND_DAILY_CALL_LIMIT: '0' });
  try {
    await waitForServer();
    const r = await generateFull(bookA);
    check('שרת שחצה את התקרה → generate-full נדחה בדלת (429, עצירה קשה)',
      r.status === 429 && r.json.spendCap === true,
      `status=${r.status} spendCap=${r.json.spendCap}`);
    check('הסירוב נרשם ביומן השרת', countLines(capped.getLog(), 'REFUSED at the door') >= 1, '');
  } finally {
    capped.child.kill();
    if (bookA) await supa.from('books').delete().eq('book_id', bookA);
    if (bookB) await supa.from('books').delete().eq('book_id', bookB);
    console.log('  ספרי הבדיקה נמחקו.');
  }
}

function writeReport() {
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `spend-proof-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`);
  const lines = [
    `תקרת הוצאה + חוסר-כפילות — הוכחה דו-כיוונית (${new Date().toISOString()})`,
    '-'.repeat(72),
    ...results.map(r => `${r.pass ? 'עבר ' : 'נכשל'}  ${r.name}${r.detail ? `  [${r.detail}]` : ''}`),
    '-'.repeat(72),
    results.every(r => r.pass) ? 'כל הבדיקות עברו.' : '⚠️ יש בדיקה שנכשלה — לא למזג.',
  ];
  fs.writeFileSync(file, lines.join('\n') + '\n', 'utf8');
  console.log(`\nנשמר: ${file}`);
}

try {
  await phaseUnit();
  await phaseServer();
  writeReport();
  if (!results.every(r => r.pass)) process.exit(1);
} catch (e) {
  console.error(`\n${e.message}`);
  writeReport();
  process.exit(1);
}
