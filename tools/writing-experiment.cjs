#!/usr/bin/env node
// Law 3 writing experiment — TEXT ONLY, no image calls anywhere in this file.
//
// Four arms from the same book data, shuffled and labelled with random letters
// so the owner reads them blind:
//   control  — the incumbent writer, no editing pass
//   strong   — the strong writer, no editing pass
//   edited   — the strong writer + the "עורכת לשון" pass
//   example  — the strong writer + editing pass + a one-shot sample page
//
// Usage:
//   node --env-file=.env tools/writing-experiment.cjs measure <bookId>
//   node --env-file=.env tools/writing-experiment.cjs run <bookId> [--arms=control,strong,edited,example]
//
// Every arm reports its own token usage. Prices for the gpt-6 family are not
// documented in this repo, so cost is reported in TOKENS — the number that is
// actually measured — and the dollar figure is left to the dashboard.

const OpenAI = require('/Users/lilybendavid/node_modules/openai');
const { createClient } = require('/Users/lilybendavid/Documents/GitHub/lifebook-ai/node_modules/@supabase/supabase-js');

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const CONTROL_MODEL = 'gpt-4o-mini';
const STRONG_MODEL  = process.env.WRITER_MODEL || 'gpt-6.2-sol';
const EDITOR_MODEL  = process.env.EDITOR_MODEL || STRONG_MODEL;

// ───────────────────── law 3 — imported, not duplicated ──────────────────────
// The measurement engine and the law-3 prompts used to live in this file, and
// server.js had its own separate writing rules. That is how an experiment comes
// to measure something the customer never gets. Both now read ../law3.js, so
// the text proved here is byte-for-byte the text the live pipeline sends.
// Node 24 can require() an ESM module with no top-level await, which law3.js
// has none of; server.js imports the same file normally.
const L3 = require('/Users/lilybendavid/Documents/GitHub/lifebook-ai/law3.js');
const {
  measure, formatMeasurement, measureAgeLanguage, measureTitle,
  findSoundWords, diffWords, mergeEditedPages, mergeRepairedPages, pageIndexes, wordRange, sentenceLimits, ageLanguageRule,
  HARD_LEVELS, law3Rules, law3SampleBlock, buildEditorPrompt, buildFixWordsPrompt, SAMPLE_PAGE,
} = L3;
const printMeasurement = (m, label) => console.log(formatMeasurement(m, label));

// The story prompt stays here: it is the EXPERIMENT's writer prompt. The live
// pipeline builds its own story prompt in server.js around the same
// law3Rules() block, because it also has to carry the template skeleton, the
// outfit/hands field rules and the brand sanitiser. law3Rules is the shared
// part; the scaffolding around it is not.
function buildStoryPrompt({ childName, childAge, childGender, storyIdea, withSample }) {
  return `אתה סופר ספרי ילדים מצוין בעברית.

${law3Rules(childAge, childGender, 'he', childName)}

שם הילד/ה: ${childName}
גיל: ${childAge}
מין: ${childGender}
רעיון הסיפור: ${storyIdea}
${withSample ? law3SampleBlock('he') : ''}
החזר JSON בלבד:
{
  "title": "string",
  "subtitle": "string",
  "outfit": "string",
  "coverMoment": "string",
  "pages": [{ "text": "string", "imagePrompt": "string", "outfit": "string", "hands": "string" }]
}

כללים:
- בדיוק 12 עמודים.
- "text" בעברית. "imagePrompt", "outfit", "hands", "coverMoment" — באנגלית בלבד, תמיד, גם כששאר הספר עברי. אסור אות עברית בתוכם.
- imagePrompt מתאר את הסצנה בלבד: הפעולה, המקום, האביזרים, הדמויות האחרות, והמסגור. אסור לתאר את מראה הילד/ה — לא שיער, לא עיניים, לא עור, לא פנים, לא גיל. הזהות באה מתמונת הייחוס, לא ממילים. לקרוא לילד/ה רק "the young storybook hero" או "the young storybook heroine".
- אסור לכתוב בגדים בתוך imagePrompt. הבגדים הם רק בשדות outfit.
- "outfit" ברמת הספר: תלבושת אחת לכל הספר, באנגלית. "outfit" בעמוד: מחרוזת ריקה, חוץ מסצנה שדורשת אחרת — פיג'מה במיטה, מעיל ומגפיים בגשם.
- "hands" בכל עמוד משלים את המשפט "The hero's hands are ___", באנגלית. אם הידיים לא עושות כלום — "empty and relaxed". אף פעם לא ריק.
- כל imagePrompt נפתח בדיוק באחד מאלה: "Wide establishing shot", "Full-body shot", "Medium shot", "Close-up". לפחות 3 wide, לפחות 3 full-body, מקסימום 2 close-up. שתי סצנות לא יכולות להיות אותו דבר.
- "coverMoment": רגע אחד מייצג מהסיפור, באנגלית, סצנה אחת במקום אחד ברגע אחד, הגיבור/ה פעם אחת בדיוק. בלי מונטאז'. בלי בגדים.
- בלי מספרי עמודים בטקסט, בלי שמות מותגים, בלי דמויות מוגנות בזכויות יוצרים.`;
}

module.exports = { measure, printMeasurement, formatMeasurement };


module.exports.buildStoryPrompt = buildStoryPrompt;
module.exports.buildEditorPrompt = buildEditorPrompt;
module.exports.buildFixWordsPrompt = buildFixWordsPrompt;
module.exports.HARD_LEVELS = HARD_LEVELS;
module.exports.wordRange = wordRange;
module.exports.SAMPLE_PAGE = SAMPLE_PAGE;

// ─────────────────────────── the writer ──────────────────────────────────────
const usageLog = [];
function logUsage(label, model, u) {
  const rec = {
    label, model,
    in: u?.prompt_tokens || 0,
    out: u?.completion_tokens || 0,
    reasoning: u?.completion_tokens_details?.reasoning_tokens || 0,
  };
  usageLog.push(rec);
  return rec;
}

function totalTokens() {
  return usageLog.reduce((a, r) => ({ in: a.in + r.in, out: a.out + r.out }), { in: 0, out: 0 });
}

async function callJson(model, prompt, label, effort = null) {
  const r = await openai.chat.completions.create({
    model,
    response_format: { type: 'json_object' },
    messages: [{ role: 'user', content: prompt }],
    // Reasoning models burn the cap before emitting a token. Measured: at 400
    // the gpt-6 family returned EMPTY, silently.
    max_completion_tokens: 16000,
    // Omitted entirely when null, so the baseline arm is byte-for-byte the
    // request production sends today. Sending an explicit "high" instead would
    // make the baseline a fourth setting rather than the control.
    ...(effort ? { reasoning_effort: effort } : {}),
  });
  logUsage(label, model, r.usage);
  const raw = r.choices?.[0]?.message?.content || '{}';
  try { return JSON.parse(raw); } catch { return {}; }
}

// One arm: write, optionally edit, then run the blocking law 3 check with up to
// ATTEMPTS rewrites. Returns the best story seen plus its history.
//
// The law says 3 attempts and production will use 3. The blind comparison runs
// at 1, because of a measurement: the probe arm used all three every time
// (fails 7 → 3 → 1), so the loop is not a safety net here, it is a flat 3×
// multiplier on an 8-arm run — ~82k output tokens, which breaches the $1 cap at
// any output price above ~$12/M, and gpt-6.2-sol's price is not published
// anywhere this repo can verify. One attempt per arm bounds the whole
// experiment under ~$0.50 even at frontier pricing. What the blind read is for
// is prose quality, and that is visible on attempt 1; the winning arm can then
// be re-run with the full loop for a fraction of the cost.
const ATTEMPTS = Number(process.env.ATTEMPTS || 1);

// `effort` applies to EVERY call in the arm — write, edit and fix. The question
// being answered is how long a whole book takes, and the three stages are serial
// on the customer's clock, so lowering it on the writer alone would measure a
// third of the saving and none of the risk.
async function runArm({ arm, model, edit, withSample, child, effort = null }) {
  const history = [];
  let best = null, bestFails = Infinity;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const written = await callJson(model, buildStoryPrompt({ ...child, withSample }), `${arm}/write${attempt}`, effort);
    let story = written, diff = null, edited0 = null;
    if (edit) {
      const edited = await callJson(EDITOR_MODEL, buildEditorPrompt({ story, ...child }), `${arm}/edit${attempt}`, effort);
      // mergeEditedPages, not `{ ...story, ...edited }`: text only, image fields
      // from the original. Changed 2026-12-03 so the harness merges the way
      // production does; changed again 2026-12-10 when both editor prompts
      // started returning ONLY the pages they changed. The old positional merge
      // would have read `edited.pages[0]` — the first CHANGED page — as page 0,
      // and shifted the whole book without a word in the log.
      story = mergeEditedPages(story, edited).story;
      diff = diffWords(written, story, child.childAge);
      edited0 = story;
    }
    // Up to 2 targeted rounds, each one driven by the words the checker actually
    // found in the text as it stands. A word that survives both rounds is
    // reported by name — the owner's instruction, in place of a silent "passed".
    const fixRounds = [];
    for (let round = 1; round <= 2; round++) {
      const al = measureAgeLanguage(story.pages || [], child.childAge);
      const sounds = findSoundWords(story.pages || [], child.childName);
      // Blocking hard words force a round. The ambiguous words and the sound
      // candidates ride along when a round happens, and on round 1 they are
      // enough to justify one on their own — they are the owner's "pass them to
      // the editor", not a verdict.
      if (!al.hard.length && !(round === 1 && (al.hardAmbiguous.length || sounds.length))) break;
      const fixed = await callJson(EDITOR_MODEL,
        buildFixWordsPrompt({ story, hard: al.hard, ambiguous: al.hardAmbiguous, sounds, ...child }),
        `${arm}/fix${round}`, effort);
      if (!Array.isArray(fixed.pages) || !fixed.pages.length) break;
      const before = story;
      const fm = mergeRepairedPages(story, fixed,
        pageIndexes({ hard: al.hard, ambiguous: al.hardAmbiguous, sounds }));
      if (!fm.applied.length) break;
      story = fm.story;
      const after = measureAgeLanguage(story.pages || [], child.childAge);
      fixRounds.push({
        round,
        asked: [...al.hard.map(h => `עמ' ${h.i}: ${h.w}`),
                ...al.hardAmbiguous.map(h => `עמ' ${h.i}: ${h.w} (דו-משמעית)`),
                ...sounds.map(s => `עמ' ${s.i}: ${s.w} (צליל)`)],
        diff: diffWords(before, story, child.childAge),
        left: after.hard.map(h => `עמ' ${h.i}: ${h.w}`),
      });
    }
    const m = measure(story, child.childName, child.childGender, child.childAge);
    const fails = m.emotion.length + m.narrator.length + m.present.length
                + m.gender.mismatches.length + m.outOfRange.length
                + (m.pages === 12 ? 0 : 10) + m.framing.reasons.length
                + m.ageLang.hard.length;
    history.push({ attempt, fails, blocking: m.blocking });
    if (fails < bestFails) { bestFails = fails; best = { story, m, written, edited0, diff, fixRounds }; }
    if (m.blocking) break;
  }
  return { ...best, history };
}

module.exports.runArm = runArm;
module.exports.usageLog = usageLog;
module.exports.CONTROL_MODEL = CONTROL_MODEL;
module.exports.STRONG_MODEL = STRONG_MODEL;

// ─────────────────────────────── CLI ────────────────────────────────────────
if (require.main === module) {
  const [cmd, bookId] = process.argv.slice(2);
  (async () => {
    if (cmd === 'measure') {
      const { data } = await db.from('books').select('child_name, child_gender, child_age, generated_book').eq('book_id', bookId).single();
      if (!data) { console.error('book not found'); process.exit(1); }
      const m = measure(data.generated_book || {}, data.child_name || '', data.child_gender, data.child_age);
      printMeasurement(m, `— ${data.child_name}`);
      (data.generated_book?.pages || []).forEach((p, i) => console.log(`\n[${i}] ${p.text}`));
      return;
    }
    if (cmd === 'run') {
      const { data } = await db.from('books')
        .select('child_name, child_gender, child_age, story_idea').eq('book_id', bookId).single();
      if (!data) { console.error('book not found'); process.exit(1); }

      const ARMS = [
        { arm: 'control', model: CONTROL_MODEL, edit: false, withSample: false },
        { arm: 'strong',  model: STRONG_MODEL,  edit: false, withSample: false },
        { arm: 'edited',  model: STRONG_MODEL,  edit: true,  withSample: false },
        { arm: 'example', model: STRONG_MODEL,  edit: true,  withSample: true  },
      ];
      // Owner ruling 2026-12-03: every arm runs twice, once on a boy and once
      // on a girl with the SAME story idea, so gender agreement is tested in
      // both directions. A model that writes a boy well and a girl badly fails.
      const GENDERS = [
        { childGender: 'בן', childName: data.child_name || 'איתן' },
        { childGender: 'בת', childName: 'נויה' },
      ];

      // Optional third arg limits the run to one gender, so a lost or failed
      // half can be re-run without paying for the half that succeeded.
      const onlyGender = process.argv[4];
      const jobs = [];
      for (const g of GENDERS) {
        if (onlyGender && g.childGender !== onlyGender) continue;
        for (const a of ARMS) jobs.push({ ...a, child: { ...g, childAge: data.child_age, storyIdea: data.story_idea } });
      }
      if (!jobs.length) { console.error(`no jobs — gender must be one of ${GENDERS.map(g => g.childGender).join(', ')}`); process.exit(1); }

      // Blind labels. The mapping is written to a file and NOT printed, so the
      // owner reads the texts without knowing which arm produced which. Letters
      // already used by a previous partial run are skipped and its mapping is
      // merged, so letters stay unique across runs of the same experiment.
      const keyPath = `${__dirname}/.writing-experiment-key.json`;
      const key = require('fs').existsSync(keyPath) ? JSON.parse(require('fs').readFileSync(keyPath, 'utf8')) : {};
      const used = new Set(Object.keys(key));
      const letters = 'אבגדהוזחטיכלמנסעפצ'.split('').filter(l => !used.has(l)).slice(0, jobs.length);
      const shuffled = letters.slice().sort(() => Math.random() - 0.5);

      const results = [];
      for (let i = 0; i < jobs.length; i++) {
        const job = jobs[i];
        const letter = shuffled[i];
        key[letter] = `${job.arm} / ${job.child.childGender} / ${job.model}${job.edit ? ' +editor' : ''}${job.withSample ? ' +sample' : ''}`;
        process.stderr.write(`running ${i + 1}/${jobs.length}...\n`);
        const t0 = Date.now();
        const before = usageLog.length;
        const r = await runArm(job);
        // Attribute tokens by position in the log, not by arm name: the same arm
        // name runs once per gender, and filtering by name summed the two.
        const mine = usageLog.slice(before);
        results.push({ letter, job, r, secs: ((Date.now() - t0) / 1000).toFixed(0),
                       tin: mine.reduce((a, x) => a + x.in, 0), tout: mine.reduce((a, x) => a + x.out, 0) });
        require('fs').writeFileSync(keyPath, JSON.stringify(key, null, 2));
      }

      // Everything paid for goes to disk as it is printed. Learned the hard way
      // on 2026-12-03: the first 8-arm run was piped through `tail`, four arms
      // of paid Hebrew scrolled off the terminal, and nothing on disk held them.
      const out = [];
      const say = (s) => { out.push(s); console.log(s); };

      results.sort((a, b) => a.letter.localeCompare(b.letter, 'he'));
      for (const { letter, r, secs, job, tin, tout } of results) {
        say(`\n\n${'='.repeat(70)}\nגרסה ${letter} — ילד/ה: ${job.child.childName} (${job.child.childGender}), ${secs}s\n${'='.repeat(70)}`);
        say(`כותרת: ${r.story.title}\nכותרת משנה: ${r.story.subtitle}\n`);
        (r.story.pages || []).forEach((p, i) => say(`[${i}] ${p.text}\n`));
        say(formatMeasurement(r.m, `גרסה ${letter}`));
        say(`  ניסיונות עד מעבר: ${r.history.map(h => `#${h.attempt}=${h.fails} כשלים`).join(', ')}`);
        say(`  טוקנים: in ${tin}, out ${tout}`);
      }
      const t = totalTokens();
      say(`\n\nסך טוקנים בהרצה הזו: in ${t.in}, out ${t.out}`);
      say(`הפירוט לפי קריאה:\n${usageLog.map(u => `  ${u.label} [${u.model}] in ${u.in} out ${u.out}${u.reasoning ? ` (reasoning ${u.reasoning})` : ''}`).join('\n')}`);

      const dir = `${__dirname}/debug`;
      require('fs').mkdirSync(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const file = `${dir}/writing-experiment-${stamp}.txt`;
      require('fs').writeFileSync(file, out.join('\n'));
      // Raw JSON too — the printed text drops the English illustration fields.
      require('fs').writeFileSync(file.replace(/\.txt$/, '.json'),
        JSON.stringify(results.map(({ letter, r, job }) => ({ letter, child: job.child, story: r.story, history: r.history })), null, 2));
      process.stderr.write(`\nsaved: ${file}\n`);
      return;
    }
    // Owner ruling 2026-12-03: the verification run. ONE configuration — the one
    // she chose in the blind read (arm `example`: strong writer + editor pass +
    // the approved sample page) — on the SAME story idea, at four ages. Not
    // blind: the whole point is that she sees which age produced which text.
    if (cmd === 'verify') {
      const { data } = await db.from('books')
        .select('child_name, child_gender, child_age, story_idea').eq('book_id', bookId).single();
      if (!data) { console.error('book not found'); process.exit(1); }
      const AGES = (process.argv[4] || '2,4,6,8').split(',').map(s => s.trim()).filter(Boolean);

      const out = [];
      const say = (s) => { out.push(s); console.log(s); };
      const results = [];
      for (const age of AGES) {
        process.stderr.write(`age ${age}...\n`);
        const t0 = Date.now();
        const before = usageLog.length;
        const r = await runArm({
          arm: `age${age}`, model: STRONG_MODEL, edit: true, withSample: true,
          child: { childName: data.child_name || 'איתן', childGender: data.child_gender,
                   childAge: age, storyIdea: data.story_idea },
        });
        const mine = usageLog.slice(before);
        results.push({ age, r, secs: ((Date.now() - t0) / 1000).toFixed(0),
                       tin: mine.reduce((a, x) => a + x.in, 0), tout: mine.reduce((a, x) => a + x.out, 0) });
      }

      for (const { age, r, secs, tin, tout } of results) {
        say(`\n\n${'='.repeat(70)}\nגיל ${age} — ${data.child_name} (${data.child_gender}), ${secs}s\n${'='.repeat(70)}`);
        say(`כותרת: ${r.story.title}`);
        say(`כותרת משנה: ${r.story.subtitle}\n`);
        (r.story.pages || []).forEach((p, i) => say(`[${i}] ${p.text}\n`));
        say(formatMeasurement(r.m, `גיל ${age}`));
        if (r.diff) {
          say(`\n  מה העורכת שינתה בפועל (מדידה: הפרש בין הטקסט של הסופר לטקסט שאחרי העריכה, לא דיווח של המודל):`);
          say(`    מילים שנעלמו (${r.diff.removed.length}): ${r.diff.removed.join(', ') || '—'}`);
          say(`    מילים שנוספו (${r.diff.added.length}): ${r.diff.added.join(', ') || '—'}`);
          say(`    מתוך רשימת המילים הקשות: לפני העריכה ${r.diff.hardBefore.length}${r.diff.hardBefore.length ? ` (${r.diff.hardBefore.join(', ')})` : ''}` +
              ` → אחרי העריכה ${r.diff.hardAfter.length}${r.diff.hardAfter.length ? ` (${r.diff.hardAfter.join(', ')})` : ''}`);
          say(`    הפרש קבוצות לא מזהה "X הוחלפה ב-Y" — הוא מראה מה נעלם ומה הופיע. הזיווג לעין שלך.`);
        } else {
          say(`\n  (אין עריכה בתצורה הזו — אין מה להשוות)`);
        }
        if (r.fixRounds && r.fixRounds.length) {
          say(`\n  שלב החלפה ממוקד — ${r.fixRounds.length} סבבים:`);
          for (const f of r.fixRounds) {
            say(`    סבב ${f.round}: נמסרו לעורכת ${f.asked.length} מילים — ${f.asked.join(' | ')}`);
            say(`      נעלמו: ${f.diff.removed.join(', ') || '—'}`);
            say(`      הופיעו: ${f.diff.added.join(', ') || '—'}`);
            say(`      שינויים נוספים מעבר למבוקש: ${Math.max(0, f.diff.removed.length - f.asked.length)} מילים (אמור להיות 0 או קרוב)`);
            say(`      נשארו אחרי הסבב: ${f.left.length ? f.left.join(' | ') : 'אין'}`);
          }
          const left = r.m.ageLang.hard;
          say(`    ${left.length ? `⚠ נשארו ${left.length} מילים אחרי 2 סבבים: ${left.map(h => `עמ' ${h.i}: ${h.w}`).join(' | ')}` : '✓ לא נשארה אף מילה קשה'}`);
        } else {
          say(`\n  שלב החלפה ממוקד: לא היה צורך — הבדיקה לא מצאה מילה קשה.`);
        }
        if (r.edited0) {
          const beforeFix = measureAgeLanguage(r.edited0.pages || [], age);
          say(`  לפני/אחרי שלב ההחלפה: ${beforeFix.hard.length} מילים קשות → ${r.m.ageLang.hard.length}`);
        }
        say(`  טוקנים: in ${tin}, out ${tout}`);
      }
      const t = totalTokens();
      say(`\n\nסך טוקנים: in ${t.in}, out ${t.out}`);
      say(`הפירוט לפי קריאה:\n${usageLog.map(u => `  ${u.label} [${u.model}] in ${u.in} out ${u.out}${u.reasoning ? ` (reasoning ${u.reasoning})` : ''}`).join('\n')}`);

      const dir = `${__dirname}/debug`;
      require('fs').mkdirSync(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const file = `${dir}/age-verify-${stamp}.txt`;
      require('fs').writeFileSync(file, out.join('\n'));
      require('fs').writeFileSync(file.replace(/\.txt$/, '.json'),
        // edited0 is the text the fix stage received. Without it the saved run
        // can only show writer -> final, so the targeted stage's own
        // before/after cannot be reconstructed after the process exits.
        JSON.stringify(results.map(({ age, r }) => ({ age, written: r.written, edited: r.edited0, story: r.story, diff: r.diff, history: r.history })), null, 2));
      process.stderr.write(`\nsaved: ${file}\n`);
      return;
    }
    // Owner ruling 2026-12-06: does a lower reasoning effort save time without
    // costing quality? ONE configuration (arm `example` — the one she approved),
    // ONE age, ONE story idea; the only thing that changes between arms is
    // `reasoning_effort`. Deliberately not blind: she asked for text vs text with
    // the levels named, because the decision is a trade and she needs to see what
    // each level buys.
    //
    // Why `null` is the first arm rather than 'high': null omits the parameter,
    // which is exactly the request production sends today. That makes the
    // baseline the incumbent, not a fourth setting.
    //
    // Cost is bounded by construction: 3 arms × the measured cost of one age at
    // this configuration (2026-12-03: in 7,398 / out 8,373) ≈ 22k in / 25k out,
    // text only, no image call anywhere in this file.
    if (cmd === 'effort') {
      const { data } = await db.from('books')
        .select('child_name, child_gender, child_age, story_idea').eq('book_id', bookId).single();
      if (!data) { console.error('book not found'); process.exit(1); }
      const LEVELS = (process.argv[4] || 'none,low,medium').split(',').map(s => s.trim()).filter(Boolean);
      const age = process.argv[5] || data.child_age || '4';

      const out = [];
      const say = (s) => { out.push(s); console.log(s); };
      const results = [];
      for (const level of LEVELS) {
        process.stderr.write(`effort ${level}...\n`);
        const t0 = Date.now();
        const before = usageLog.length;
        const r = await runArm({
          arm: `eff-${level}`, model: STRONG_MODEL, edit: true, withSample: true,
          effort: level === 'none' ? null : level,
          child: { childName: data.child_name || 'איתן', childGender: data.child_gender,
                   childAge: age, storyIdea: data.story_idea },
        });
        const mine = usageLog.slice(before);
        results.push({
          level, r,
          secs: ((Date.now() - t0) / 1000).toFixed(0),
          tin:  mine.reduce((a, x) => a + x.in, 0),
          tout: mine.reduce((a, x) => a + x.out, 0),
          // Reasoning tokens are the mechanism under test, so they are reported
          // on their own and not buried inside `out`.
          treason: mine.reduce((a, x) => a + x.reasoning, 0),
          calls: mine.length,
        });
      }

      for (const { level, r, secs, tin, tout, treason, calls } of results) {
        say(`\n\n${'='.repeat(70)}\nמאמץ חשיבה: ${level === 'none' ? 'ברירת מחדל (כמו בייצור היום)' : level} — גיל ${age}, ${secs} שניות\n${'='.repeat(70)}`);
        say(`כותרת: ${r.story.title}`);
        say(`כותרת משנה: ${r.story.subtitle}\n`);
        (r.story.pages || []).forEach((p, i) => say(`[${i}] ${p.text}\n`));
        say(formatMeasurement(r.m, `מאמץ ${level}`));
        say(`  קריאות: ${calls} · טוקנים: in ${tin}, out ${tout} (מהם חשיבה ${treason})`);
        say(`  שלב החלפה ממוקד: ${r.fixRounds?.length ? `${r.fixRounds.length} סבבים` : 'לא היה צורך'}`);
      }

      // The comparison table, so the trade is one row per level instead of three
      // screens of prose to hold in the head at once.
      say(`\n\n${'='.repeat(70)}\nההשוואה\n${'='.repeat(70)}`);
      say(`${'מאמץ'.padEnd(10)} ${'שניות'.padEnd(7)} ${'out'.padEnd(7)} ${'חשיבה'.padEnd(7)} ${'כשלים'.padEnd(7)} ${'חוסם?'.padEnd(7)} מילים קשות`);
      for (const { level, r, secs, tout, treason } of results) {
        const fails = r.m.emotion.length + r.m.narrator.length + r.m.present.length
                    + r.m.gender.mismatches.length + r.m.outOfRange.length
                    + (r.m.pages === 12 ? 0 : 10) + r.m.framing.reasons.length
                    + r.m.ageLang.hard.length;
        say(`${String(level).padEnd(10)} ${String(secs).padEnd(7)} ${String(tout).padEnd(7)} ${String(treason).padEnd(7)} ${String(fails).padEnd(7)} ${(r.m.blocking ? 'עובר' : 'נכשל').padEnd(7)} ${r.m.ageLang.hard.length}`);
      }
      say(`\nהערה: "כשלים" הוא סכום הפריטים שהמדידה מצאה, לא ציון איכות. את האיכות`);
      say(`קובעת העין שלך על הטקסטים למעלה — המדידה רק מוודאת שאין כשל חוק 3.`);

      const t = totalTokens();
      say(`\nסך טוקנים: in ${t.in}, out ${t.out}`);
      say(`הפירוט לפי קריאה:\n${usageLog.map(u => `  ${u.label} [${u.model}] in ${u.in} out ${u.out}${u.reasoning ? ` (reasoning ${u.reasoning})` : ''}`).join('\n')}`);

      const dir = `${__dirname}/debug`;
      require('fs').mkdirSync(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const file = `${dir}/effort-${stamp}.txt`;
      require('fs').writeFileSync(file, out.join('\n'));
      require('fs').writeFileSync(file.replace(/\.txt$/, '.json'),
        JSON.stringify(results.map(({ level, r, secs, tin, tout, treason }) =>
          ({ level, secs, tin, tout, treason, written: r.written, edited: r.edited0, story: r.story, diff: r.diff, history: r.history })), null, 2));
      process.stderr.write(`\nsaved: ${file}\n`);
      return;
    }
    console.error('usage: measure <bookId> | run <bookId> [gender] | verify <bookId> [ages] | effort <bookId> [levels] [age]');
    process.exit(1);
  })().catch(e => { console.error(e.message); process.exit(1); });
}
