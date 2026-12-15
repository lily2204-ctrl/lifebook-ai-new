#!/usr/bin/env node
/**
 * Unlock lockdown — the both-direction proof (owner ruling 2026-12-15, group א).
 *
 * The door being closed is proved in BOTH directions, per the standing rule:
 * a gate that blocks everything is as broken as a gate that blocks nothing.
 *
 * Two phases, because the auth guard behaves differently with and without a
 * configured secret, and both behaviours are part of the ruling:
 *
 *   noauth — run while the server has NO ADMIN_JWT_SECRET:
 *     · POST /unlock with no token      → 503 (admin not configured)
 *     · POST /unlock with a VALID token → 503 (no secret = closed for everyone)
 *
 *   auth — run while the server HAS ADMIN_JWT_SECRET (same value in this
 *   process's env, so the tool can mint a real token):
 *     · no token                        → 401
 *     · garbage token                   → 401
 *     · valid token, book A, TWO PARALLEL calls → exactly ONE wins the claim
 *     · valid token, book A, third call (replay) → alreadyUnlocked:true
 *     · valid token, book B, fresh      → claim wins (the gate does not block
 *       a legitimate unlock — the other direction)
 *     · DB read-back: both rows paid + unlocked
 *
 * Costs nothing: the two test rows are bare inserts with every image slot
 * pre-filled ('SEED-PENDING'), so missingIllustrations() finds nothing and
 * resumeAfterPayment is never started. No customerEmail → the email helpers
 * return without sending. Rows are deleted at the end.
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { createClient } from '@supabase/supabase-js';

const BASE = process.env.PILOT_BASE || 'http://localhost:8080';
const OUT  = path.join(os.homedir(), 'Documents', 'lifebook-books', 'unlock-proof');
const supa = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const results = [];
function check(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log(`  ${pass ? '✔' : '✘'} ${name}${detail ? ` — ${detail}` : ''}`);
  return pass;
}

async function unlock(bookId, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}/api/books/${bookId}/unlock`, { method: 'POST', headers });
  let json; try { json = await res.json(); } catch { json = {}; }
  return { status: res.status, json };
}

async function insertTestBook(label) {
  const bookId = crypto.randomUUID();
  const { error } = await supa.from('books').insert({
    book_id: bookId,
    child_name: `הוכחת-נעילה ${label}`,
    child_age: '3', child_gender: 'בן', language: 'he',
    story_idea: 'שורת בדיקה — אינה נשלחת לשום מודל',
    customer_email: '',               // no address → email helpers return silently
    payment_status: 'pending',
    purchase_unlocked: false,
    cover_image: 'SEED-PENDING',
    full_images: Array.from({ length: 12 }, () => 'SEED-PENDING'),
    generated_book: { title: 'ספר בדיקה', pages: Array.from({ length: 12 }, (_, i) => ({ pageNumber: i + 1, text: 'בדיקה' })) },
  });
  if (error) throw new Error(`test insert failed: ${error.message}`);
  return bookId;
}

async function deleteTestBook(bookId) {
  const { error } = await supa.from('books').delete().eq('book_id', bookId);
  if (error) console.warn(`  (ניקוי נכשל עבור ${bookId}: ${error.message})`);
}

async function phaseNoAuth() {
  console.log('\nשלב 1 — שרת בלי ADMIN_JWT_SECRET (הדלת סגורה לכולם):');
  const anyId = crypto.randomUUID();
  const a = await unlock(anyId, null);
  check('בלי טוקן → 503', a.status === 503, `status=${a.status}`);
  // A token signed with SOME secret — the server has none, so it must still refuse.
  const fakeToken = jwt.sign({ username: 'owner' }, 'any-secret-at-all');
  const b = await unlock(anyId, fakeToken);
  check('עם טוקן (אין סוד בשרת) → 503', b.status === 503, `status=${b.status}`);
}

async function phaseAuth() {
  const secret = process.env.ADMIN_JWT_SECRET;
  if (!secret) throw new Error('ADMIN_JWT_SECRET חסר בסביבת הכלי — הריצי עם אותו .env של השרת');
  console.log('\nשלב 2 — שרת עם ADMIN_JWT_SECRET:');

  const bookA = await insertTestBook('א');
  const bookB = await insertTestBook('ב');
  console.log(`  ספרי בדיקה: A=${bookA.substring(0, 8)} B=${bookB.substring(0, 8)}`);

  try {
    const noTok = await unlock(bookA, null);
    check('בלי טוקן → 401', noTok.status === 401, `status=${noTok.status}`);

    const badTok = await unlock(bookA, 'not-a-jwt');
    check('טוקן זבל → 401', badTok.status === 401, `status=${badTok.status}`);

    const wrongKey = await unlock(bookA, jwt.sign({ username: 'owner' }, 'the-wrong-secret'));
    check('טוקן חתום בסוד שגוי → 401', wrongKey.status === 401, `status=${wrongKey.status}`);

    const token = jwt.sign({ username: 'owner' }, secret, { expiresIn: '10m' });

    // Two PARALLEL claims on the same locked book — exactly one may win.
    const [p1, p2] = await Promise.all([unlock(bookA, token), unlock(bookA, token)]);
    const winners = [p1, p2].filter(r => r.status === 200 && r.json.alreadyUnlocked === false).length;
    const losers  = [p1, p2].filter(r => r.status === 200 && r.json.alreadyUnlocked === true).length;
    check('שתי קריאות מקבילות → בדיוק זוכה אחד', winners === 1 && losers === 1,
      `winners=${winners} losers=${losers} (status ${p1.status}/${p2.status})`);

    // Replay — a third call on the now-unlocked book sends nothing.
    const replay = await unlock(bookA, token);
    check('שידור חוזר → alreadyUnlocked:true', replay.status === 200 && replay.json.alreadyUnlocked === true,
      `status=${replay.status} alreadyUnlocked=${replay.json.alreadyUnlocked}`);

    // The other direction: a fresh locked book must still unlock normally.
    const fresh = await unlock(bookB, token);
    check('ספר נעול טרי → הפתיחה מצליחה', fresh.status === 200 && fresh.json.alreadyUnlocked === false,
      `status=${fresh.status} alreadyUnlocked=${fresh.json.alreadyUnlocked}`);

    // DB read-back — the flags really flipped.
    const { data, error } = await supa.from('books')
      .select('book_id, payment_status, purchase_unlocked')
      .in('book_id', [bookA, bookB]);
    if (error) throw error;
    const allPaid = data.length === 2 && data.every(r => r.purchase_unlocked === true && r.payment_status === 'paid');
    check('קריאת DB: שני הספרים paid+unlocked', allPaid,
      data.map(r => `${r.book_id.substring(0, 8)}:${r.payment_status}/${r.purchase_unlocked}`).join(' '));
  } finally {
    await deleteTestBook(bookA);
    await deleteTestBook(bookB);
    console.log('  ספרי הבדיקה נמחקו.');
  }
}

function writeReport(phase) {
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `unlock-proof-${phase}.txt`);
  const lines = [
    `נעילת /unlock — הוכחה דו-כיוונית, שלב "${phase}" (${new Date().toISOString()})`,
    '-'.repeat(72),
    ...results.map(r => `${r.pass ? 'עבר ' : 'נכשל'}  ${r.name}${r.detail ? `  [${r.detail}]` : ''}`),
    '-'.repeat(72),
    results.every(r => r.pass) ? 'כל הבדיקות בשלב הזה עברו.' : '⚠️ יש בדיקה שנכשלה — לא למזג.',
  ];
  fs.writeFileSync(file, lines.join('\n') + '\n', 'utf8');
  console.log(`\nנשמר: ${file}`);
}

const [phase] = process.argv.slice(2);
try {
  if (phase === 'noauth')     await phaseNoAuth();
  else if (phase === 'auth')  await phaseAuth();
  else { console.log('noauth | auth'); process.exit(1); }
  writeReport(phase);
  if (!results.every(r => r.pass)) process.exit(1);
} catch (e) { console.error(`\n${e.message}`); process.exit(1); }
