#!/usr/bin/env node
// Diagnosis only — owner request 2026-12-07, stage A. Reads stories that
// already exist and measures how much the WORLD changes across the twelve
// pages. No AI call, no DB write, nothing paid.
//
// The complaint it has to answer with numbers rather than impressions: "8 of
// 12 pages on the same hill with the same kite and fox, 4 pages in the same
// kitchen, one secondary character, and no breathtaking illustration."
//
// What this measures, and what it CANNOT:
//   · Places are found by a word list. A word list is a weak instrument — it
//     cannot tell "the hill at the edge of the field" from "the hill" two
//     miles away, and it knows only the nouns written into it. Every page's
//     matched words are therefore PRINTED, so the grouping can be checked by
//     eye instead of trusted, and any page where no place word matched is
//     reported as NOT CLASSIFIED rather than silently counted as a new place.
//   · "Breathtaking" is not measurable here at all. The nearest proxy — a
//     wide shot whose scene opens onto something large — is printed as a
//     candidate list and labelled a proxy, not a verdict.
//
// Usage:
//   node --env-file=.env tools/dump-scene-variety.mjs            (live book + saved arms)

import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const LIVE_BOOK = '250114df-6bb4-4a7b-acb6-5d7019a36b56';
const DEBUG_DIR = path.join(import.meta.dirname, 'debug');

// Place nouns. Deliberately broad — a place that exists in a story but not in
// this list shows up as "not classified", which is the honest outcome, rather
// than as a place that does not exist.
const PLACES = [
  'field', 'meadow', 'grass', 'hill', 'hilltop', 'fence', 'gate', 'path',
  'kitchen', 'table', 'oven', 'counter', 'stool', 'bedroom', 'bed', 'window',
  'living room', 'hallway', 'door', 'garden', 'yard', 'forest', 'woods', 'tree',
  'river', 'stream', 'pond', 'puddle', 'lake', 'beach', 'sea', 'shore',
  'street', 'road', 'market', 'shop', 'bakery', 'park', 'playground', 'school',
  'library', 'barn', 'shed', 'cave', 'bridge', 'rooftop', 'balcony', 'stairs',
  'mountain', 'valley', 'desert', 'snow', 'bus', 'car', 'boat', 'train',
];

// Characters other than the hero. Same caveat as PLACES.
const CHARACTERS = [
  'fox', 'fox cub', 'dog', 'puppy', 'cat', 'kitten', 'bird', 'rabbit', 'horse',
  'mother', 'mum', 'mom', 'father', 'dad', 'grandmother', 'grandma',
  'grandfather', 'grandpa', 'sister', 'brother', 'baby', 'friend', 'neighbour',
  'neighbor', 'teacher', 'baker', 'shopkeeper', 'woman', 'man', 'elderly',
  'another child', 'children', 'boy', 'girl',
];

const FRAMINGS = ['wide establishing shot', 'full-body shot', 'medium shot', 'close-up'];

const hit = (text, list) => {
  const t = ` ${String(text).toLowerCase().replace(/[^a-z\s-]/g, ' ').replace(/\s+/g, ' ')} `;
  // Longest first so "fox cub" is not reported twice as "fox" and "fox cub".
  const found = [];
  for (const w of [...list].sort((a, b) => b.length - a.length)) {
    if (t.includes(` ${w} `) || t.includes(` ${w}s `)) {
      if (!found.some(f => f.includes(w))) found.push(w);
    }
  }
  return found;
};

function analyse(label, story) {
  const pages = story?.pages || [];
  const rows = pages.map((p, i) => {
    const prompt = String(p.imagePrompt || '');
    const lower = prompt.toLowerCase();
    return {
      i,
      places: hit(prompt, PLACES),
      chars: hit(prompt, CHARACTERS),
      framing: FRAMINGS.find(f => lower.startsWith(f)) || '—',
      prompt,
    };
  });

  console.log(`\n${'='.repeat(78)}`);
  console.log(label);
  console.log('='.repeat(78));

  for (const r of rows) {
    console.log(`עמ' ${String(r.i).padStart(2)} | ${r.framing.padEnd(23)} | מקום: ${
      r.places.length ? r.places.join(', ') : '— לא מסווג'} | דמויות: ${
      r.chars.length ? r.chars.join(', ') : '—'}`);
  }

  // Longest run of consecutive pages that share at least one place word. This
  // is what "8 pages on the same hill" means operationally, without asking a
  // classifier to name the place.
  let run = 1, longest = 1, runStart = 0, bestStart = 0;
  for (let i = 1; i < rows.length; i++) {
    const shares = rows[i].places.some(p => rows[i - 1].places.includes(p));
    if (shares) { run++; } else { run = 1; runStart = i; }
    if (run > longest) { longest = run; bestStart = runStart; }
  }

  const unclassified = rows.filter(r => !r.places.length).map(r => r.i);
  const distinctPlaces = new Set(rows.flatMap(r => r.places));
  const charFirst = new Map();
  for (const r of rows) for (const c of r.chars) if (!charFirst.has(c)) charFirst.set(c, r.i);
  const charPages = new Map();
  for (const r of rows) for (const c of r.chars) charPages.set(c, (charPages.get(c) || 0) + 1);

  console.log('-'.repeat(78));
  console.log(`מילות מקום שונות בספר : ${distinctPlaces.size} — ${[...distinctPlaces].join(', ')}`);
  console.log(`רצף הארוך ביותר באותו מקום : ${longest} עמודים (מעמ' ${bestStart})`);
  console.log(`עמודים לא מסווגים (אין מילת מקום ברשימה) : ${unclassified.length}${
    unclassified.length ? ` — ${unclassified.join(', ')}` : ''}`);
  console.log(`דמויות משנה : ${charFirst.size}`);
  for (const [c, first] of [...charFirst].sort((a, b) => a[1] - b[1])) {
    console.log(`   ${c.padEnd(14)} מופיעה לראשונה בעמ' ${first}, בסך הכול ב-${charPages.get(c)} עמודים`);
  }

  // Proxy for a "wow" page, labelled as a proxy. A wide shot alone is not it —
  // page 2 of the test book is a wide shot of the same field as page 4.
  const BIG = ['broad', 'vast', 'endless', 'huge', 'enormous', 'horizon', 'sky filling',
    'from above', 'from high', 'stretching', 'as far as', 'towering', 'golden light',
    'milky way', 'thousands'];
  const wow = rows.filter(r => r.framing === 'wide establishing shot' && hit(r.prompt, BIG).length);
  console.log(`מועמדים לעמוד "וואו" (פרוקסי, לא פסק דין) : ${wow.length ? wow.map(r => `עמ' ${r.i}`).join(', ') : 'אין'}`);
  for (const r of wow) console.log(`   עמ' ${r.i}: ${hit(r.prompt, BIG).join(', ')}`);

  return { longest, distinct: distinctPlaces.size, chars: charFirst.size };
}

// ── gather every story that already exists, free ─────────────────────────────
const stories = [];

if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data, error } = await sb.from('books')
    .select('generated_book, story_idea').eq('book_id', LIVE_BOOK).single();
  if (error) console.warn(`(הספר החי לא נקרא: ${error.message})`);
  else {
    stories.push([`ספר הבדיקה החי ${LIVE_BOOK.slice(0, 8)} — התצורה שאושרה`, data.generated_book]);
    console.log('רעיון הסיפור שהוזן (זהה בכל הזרועות למטה):\n');
    console.log(data.story_idea);
  }
}

// Saved experiment arms — same brief, different model/effort/sample settings.
for (const f of fs.readdirSync(DEBUG_DIR).filter(n => /^(effort|writing-experiment)-.*\.json$/.test(n))) {
  const j = JSON.parse(fs.readFileSync(path.join(DEBUG_DIR, f), 'utf8'));
  for (const arm of (Array.isArray(j) ? j : Object.values(j))) {
    const story = arm.written || arm.story;
    if (story?.pages?.length) stories.push([`${f} · זרוע ${arm.level || arm.letter || '?'}`, story]);
  }
}

const summary = stories.map(([label, s]) => [label, analyse(label, s)]);

console.log(`\n${'='.repeat(78)}`);
console.log('סיכום — אותו רעיון סיפור, שמונה כתיבות עצמאיות');
console.log('='.repeat(78));
console.log('רצף באותו מקום | מילות מקום | דמויות משנה | זרוע');
for (const [label, s] of summary) {
  console.log(`${String(s.longest).padStart(13)} | ${String(s.distinct).padStart(10)} | ${
    String(s.chars).padStart(12)} | ${label}`);
}
console.log('\nהמגבלה: המקומות מזוהים ברשימת מילים, לא במנתח סצנות. השורות למעלה');
console.log('מדפיסות את המילים שנמצאו בכל עמוד כדי שאפשר יהיה לבדוק בעין.');
