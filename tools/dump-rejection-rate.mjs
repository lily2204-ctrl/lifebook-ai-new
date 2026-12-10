#!/usr/bin/env node
// Owner request 2026-12-07, item 8: "measure from existing books how often a
// story was rejected after editing" — WITHOUT changing the order of the steps.
//
// Read-only: no AI call, no DB write, nothing paid.
// Usage: node --env-file=.env tools/dump-rejection-rate.mjs
//
// The honest shape of the answer, before any number:
//
//   1. The engine does not HAVE a rejection after editing. The post-edit verdict
//      (server.js, "GATE law 3 after editing") is a console.log. It passes or
//      fails and the book ships either way. The only place a story is rejected
//      and rewritten is BEFORE the editor, inside the 3-attempt writing loop.
//   2. Neither number is persisted. generated_book stores title, subtitle,
//      outfit, coverMoment and the pages — no attempt count, no editor result,
//      no law-3 verdict. Those lines existed only in the run's log, and the
//      logs of the runs in question are gone with Railway.
//
// So this tool measures the two things that CAN still be measured from what was
// kept, and says which question each one answers:
//
//   A. The shipped text, re-measured now. Does the story that actually reached
//      the page pass law 3 today? That is the outcome the post-edit verdict
//      would have printed — recomputed from the same function, on the same
//      text. It cannot tell whether the editor fixed it or it was clean all
//      along, because the pre-edit text was overwritten in place.
//   B. The attempt histories saved in tools/debug by the writing experiments.
//      Those DO record {attempt, fails, blocking} per writing, so they give a
//      real rejection rate for the writing loop — but on experiment arms, not
//      on customer books.

import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { measure as measureLaw3 } from '../law3.js';

const DEBUG_DIR = path.join(import.meta.dirname, 'debug');

// ── A. the shipped text, re-measured ────────────────────────────────────────
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data, error } = await sb.from('books')
  .select('book_id, child_name, child_age, child_gender, language, generated_book, created_at')
  .order('created_at', { ascending: true });
if (error) { console.error(error.message); process.exit(1); }

console.log('א. הטקסט שנשלח בפועל, נמדד מחדש היום בחוק 3');
console.log('='.repeat(78));

let measured = 0, passed = 0;
for (const b of data) {
  const story = b.generated_book;
  if (!story?.pages?.length) continue;
  // Hebrew only — every checker in law3.js reads Hebrew, so measuring an
  // English book would produce a number that means nothing.
  if (b.language && b.language !== 'he') {
    console.log(`${b.book_id.slice(0, 8)} · ${b.created_at.slice(0, 10)} · language=${b.language} — לא נמדד, חוק 3 קורא עברית בלבד`);
    continue;
  }
  const m = measureLaw3(story, b.child_name, b.child_gender, b.child_age);
  measured++;
  if (m.blocking) passed++;
  console.log(`${b.book_id.slice(0, 8)} · ${b.created_at.slice(0, 10)} · ${String(b.child_name || '—').padEnd(12)} · גיל ${
    String(b.child_age ?? '?').padStart(2)} · ${m.blocking ? 'PASS' : 'FAIL'}${
    m.blocking ? '' : ` — ${m.failures.join('; ')}`}`);
}
console.log('-'.repeat(78));
console.log(`נמדדו ${measured} ספרים · ${passed} עוברים · ${measured - passed} נכשלים`);
console.log('מה זה לא אומר: אין כאן השוואה ל"לפני העריכה". העריכה דורסת את הטקסט');
console.log('באותו שדה, ולא נשמר עותק, ולכן אי אפשר לדעת מהנתון הזה אם העורך תיקן');
console.log('את הספר או שהוא נולד נקי. שימו לב גם שרוב הספרים כאן נכתבו לפני שחוק 3');
console.log('בכלל היה בקוד — מדידה שלהם היא מדידה למפרע של תקן שלא חל עליהם.');

// ── B. the attempt histories that were saved ────────────────────────────────
console.log(`\n\nב. היסטוריות הניסיונות שכן נשמרו (זרועות ניסוי, לא ספרי לקוח)`);
console.log('='.repeat(78));

let writings = 0, needed2 = 0, firstTryClean = 0;
for (const f of fs.readdirSync(DEBUG_DIR).filter(n => n.endsWith('.json'))) {
  const j = JSON.parse(fs.readFileSync(path.join(DEBUG_DIR, f), 'utf8'));
  for (const arm of (Array.isArray(j) ? j : Object.values(j))) {
    if (!arm || typeof arm !== 'object' || !Array.isArray(arm.history)) continue;
    writings++;
    const attempts = arm.history.length;
    if (attempts > 1) needed2++;
    const first = arm.history[0];
    if (first.fails === 0) firstTryClean++;
    console.log(`${f.slice(0, 26).padEnd(26)} · זרוע ${String(arm.level || arm.letter || arm.age || '?').padEnd(7)} · ${
      attempts} ניסיון/ות · כשלי חוק 3 בניסיון הראשון: ${first.fails} · חוסם: ${first.blocking ? 'כן' : 'לא'}${
      arm.edited ? ' · עבר עורך' : ''}`);
  }
}
console.log('-'.repeat(78));
console.log(`${writings} כתיבות · ${needed2} נדרשו לניסיון שני · ${firstTryClean} יצאו נקיות מהניסיון הראשון`);
console.log(`שיעור הפסילה בלולאת הכתיבה: ${writings ? (100 * needed2 / writings).toFixed(0) : '—'}%`);
console.log('הסיבה למספר הזה, כדי שלא ייקרא כהצלחה: בזרועות האלה כשלי חוק 3 היו');
console.log('ברובם לא-חוסמים, ולכן גם זרוע עם 15 כשלים לא נפסלה ולא נכתבה מחדש.');
console.log('זה שיעור הפסילה בפועל, לא שיעור התקינות.');

console.log(`\n\nמה חסר כדי לענות על השאלה כמו שצריך`);
console.log('='.repeat(78));
console.log('שלוש שורות שהיו צריכות להישמר לכל ספר, ואינן נשמרות: מספר ניסיונות');
console.log('הכתיבה, פסק חוק 3 לפני העריכה, ופסק חוק 3 אחרי העריכה. הן מודפסות');
console.log('ללוג ונעלמות איתו. אם את רוצה מדידה אמיתית של "שיעור הפסילות אחרי');
console.log('העריכה" — צריך לשמור אותן ב-generated_book, וזה שינוי בצינור החי,');
console.log('ולכן לא נעשה כאן ללא אישורך.');
