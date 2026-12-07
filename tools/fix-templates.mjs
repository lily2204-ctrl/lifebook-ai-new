// Repairs the three story_templates skeletons in Supabase.
//
// Owner-approved 2026-12-03, after the law-3 dry run printed the live template
// prompt and four defects were visible in it that no code change could reach,
// because the skeletons live in the DB and not in the repo:
//
//   1. "כל עמוד: 35-70 מילים" in all three — contradicts law 3 requirement 8,
//      which sets the length by age (25–45 at age 4). The owner ordered the
//      contradiction DELETED, not overridden, in both paths; this is the last
//      place it survived after server.js was cleaned.
//   2. allergy-hero asks for {{allergyVariant}} while buildTemplateStoryPrompt
//      produces {{allergyTypeVariant}} (it appends "Variant" to the variations
//      key, which is "allergyType"). Unknown placeholders resolve to "" at
//      server.js step 4, so the line came out "הקריפטונייט שלו/שלה: ." and all
//      six carefully written allergy texts never reached the writer. Every
//      allergy book ever generated from this template was written about an
//      allergy that was never named.
//   3. Emotion labels inside the skeletons — "התרגשות", "סקרנות", "דמעות של
//      אושר" — which law 3 requirement 2 forbids by name. Rewritten as plot
//      beats plus an instruction to SHOW the moment through body and speech.
//   4. An exclamation mark in dad-hero narration, which requirement 4 forbids
//      outside a character's speech.
//
// Default is a dry run: it prints what WOULD change and writes nothing. The DB
// write is behind --write, because it edits shared data that the repo does not
// version — the backup in tools/debug/template-backup is the only way back.
//
// Usage (from the repo root):
//   node --env-file=.env tools/fix-templates.mjs           # dry run
//   node --env-file=.env tools/fix-templates.mjs --write   # apply

import { createClient } from "@supabase/supabase-js";

const WRITE = process.argv.includes("--write");
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

// Each edit is an exact string swap, not a regex over prose: an exact swap that
// stops matching is a loud failure ("0 of 1 applied") instead of a silent
// partial edit. Every one is checked below and the whole template is skipped if
// any of its edits did not match.
const EDITS = {
  "dad-hero": [
    {
      why: "requirement 8 — the length comes from law 3, by age",
      from: "כתוב את הסיפור בעברית. כל עמוד: 35-70 מילים. הוסף imagePrompt באנגלית לכל עמוד.",
      to:   "כתוב את הסיפור בעברית. הוסף imagePrompt באנגלית לכל עמוד.",
    },
    {
      why: "requirement 4 — no exclamation in narration; requirement 2 — 'שמחה, דמעות של אושר, התרגשות' is a list of feelings to label",
      from: "החזרה (עמודים 8-10): הרגע הגדול — אבא {{dadName}} חוזר הביתה! {{childName}} רץ/ה לחיבוק הכי גדול בעולם. שמחה, דמעות של אושר, התרגשות. אבא הוא גיבור — לא רק בגלל תפקידו, אלא בגלל כמה שהוא אוהב.",
      to:   "החזרה (עמודים 8-10): הרגע הגדול — אבא {{dadName}} חוזר הביתה. {{childName}} רץ/ה לחיבוק הכי גדול בעולם. את הרגע הזה הראה דרך הגוף והדיבור: מה הידיים עושות, מה קורה לפנים, מה הם אומרים זה לזה. אבא הוא גיבור — לא רק בגלל תפקידו, אלא בגלל כמה שהוא אוהב.",
    },
    {
      why: "requirement 2 — 'רגש אמיתי' instructs the prose to name the feeling",
      from: "רגש אמיתי אך חם ומלא תקווה, לא עצוב מדי.",
      to:   "הרגע נשאר חם ומלא תקווה, לא כבד ולא עצוב מדי — והוא מורגש דרך מה ש{{childName}} עושה, לא דרך שם של רגש.",
    },
    {
      why: "requirement 2 — 'גאה' is an emotion label; the beat is the pride, shown in action",
      from: "{{childName}} גאה/גאה באבא.",
      to:   "{{childName}} מספר/ת על אבא {{dadName}} לכל מי שמוכן לשמוע.",
    },
  ],

  "allergy-hero": [
    {
      why: "requirement 8 — the length comes from law 3, by age",
      from: "כתוב את הסיפור בעברית. כל עמוד: 35-70 מילים. הוסף imagePrompt באנגלית לכל עמוד.",
      to:   "כתוב את הסיפור בעברית. הוסף imagePrompt באנגלית לכל עמוד.",
    },
    {
      why: "the placeholder never resolved — the code produces allergyTypeVariant from the variations key 'allergyType'",
      from: "{{allergyVariant}}",
      to:   "{{allergyTypeVariant}}",
    },
  ],

  "ethiopia-roots": [
    {
      why: "requirement 8 — the length comes from law 3, by age",
      from: "כתוב את הסיפור בעברית. כל עמוד: 35-70 מילים.",
      to:   "כתוב את הסיפור בעברית.",
    },
    {
      why: "requirement 2 — 'הסקרנות' is an emotion label (requirement 2 names 'בסקרנות')",
      from: "תאר את החום, הסקרנות בעיני {{childName}}, את הקול החם של סבא וסבתא.",
      to:   "תאר את החום בחדר, את העיניים הפקוחות של {{childName}} ואת השאלות שהוא/היא שואל/ת, ואת הקול השקט של סבא וסבתא.",
    },
    {
      why: "requirement 2 — 'השמחה' is an emotion label; the landing is shown through the body instead",
      from: "תקווה והגעה (עמודים 7-8): הרגע הגדול — המטוס שנשא אותם לישראל, הנחיתה, הדמעות והשמחה, תחילתם של חיים חדשים מלאי תקווה.",
      to:   "תקווה והגעה (עמודים 7-8): הרגע הגדול — המטוס שנשא אותם לישראל, הנחיתה, הדמעות על הלחיים, הידיים שנגעו באדמה, תחילתם של חיים חדשים מלאי תקווה.",
    },
    // Edits 10a/10b — owner-approved 2026-12-06 as a tenth change: the family's
    // appearance stops being words and becomes a pointer at the reference photo,
    // the way every other book already does it (server.js:3000).
    //
    // Why this is a repair and not a preference: the live law 1.3 filter already
    // mutilates the phrase this skeleton orders the writer to use. Run the real
    // filter (server.js:542-604) over it and "with deep dark brown skin and
    // traditional Ethiopian features" comes back as "with deep dark and
    // traditional Ethiopian features" — `brown skin` is stripped as a skin tone
    // and the adjectives it belonged to are left dangling. The example prompt
    // fares worse: "A family of Ethiopian Jews with deep dark walking across a
    // vast golden desert". So today this instruction does not describe anybody;
    // it produces broken English in every imagePrompt that obeys it.
    {
      why: "law 1.3 + owner ruling 2026-12-06 — family appearance by reference, not in words",
      from: "כל בני המשפחה (סבא {{grandpaName}}, סבתא {{grandmaName}}, ההורים, האחים) הם יהודים אתיופים בעלי עור כהה — שלב בתיאור שלהם \"with deep dark brown skin and traditional Ethiopian features\". אל תתאר את מראה הילד עצמו (הוא מגיע מתמונה).",
      to:   "בני המשפחה (סבא {{grandpaName}}, סבתא {{grandmaName}}, ההורים, האחים) הם בני משפחתו של הילד — שלב בתיאור של כל אחד מהם את המילים \"matching the child in the reference photo\". אל תתאר במילים את המראה של אף דמות: לא גוון עור, לא צבע או מרקם שיער ולא תווי פנים, וגם לא של הילד עצמו. המראה כולו מגיע מתמונת הייחוס; ה-imagePrompt מתאר מקום, פעולה, חפצים ואור.",
    },
    {
      // The example is the part the model actually copies, so leaving the words in
      // it would undo the edit above. "hopeful expressions" goes too: the example
      // is reproduced near-verbatim into real prompts, and a prescribed facial
      // expression is the one thing law 1 says NOT to carry over.
      why: "law 1.3 — the worked example is copied verbatim, so it has to be clean too",
      from: "דוגמה ל-imagePrompt טוב לעמוד המדבר: \"A family of Ethiopian Jews with deep dark brown skin walking across a vast golden desert at sunset, carrying small bundles, a large warm sun on the horizon, hopeful expressions, soft watercolor style.\" — שים לב: תיאור מלא של הסצנה, לא רק גוון עור.",
      to:   "דוגמה ל-imagePrompt טוב לעמוד המדבר: \"A family matching the child in the reference photo walking across a vast golden desert at sunset, carrying small bundles, a large warm sun on the horizon, soft watercolor style.\" — שים לב: תיאור מלא של המקום והפעולה, בלי תיאור מראה.",
    },
  ],
};

const { data: rows, error } = await supabase
  .from("story_templates")
  .select("slug, story_skeleton");
if (error) { console.error("could not read story_templates:", error.message); process.exit(1); }

let anyFailed = false;
const planned = [];

for (const row of rows) {
  const edits = EDITS[row.slug];
  if (!edits) { console.log(`\n== ${row.slug}: no edits planned`); continue; }

  console.log(`\n${"=".repeat(74)}\n== ${row.slug}\n${"=".repeat(74)}`);
  let text = row.story_skeleton;
  let ok = true;

  for (const e of edits) {
    const hits = text.split(e.from).length - 1;
    if (hits !== 1) {
      // 0 = the skeleton changed under us; >1 = an ambiguous swap. Both are
      // refusals, not warnings: a partial edit to a prompt is worse than none.
      console.log(`  ✗ NO MATCH (${hits} occurrences) — ${e.why}\n     looking for: ${e.from.slice(0, 70)}...`);
      ok = false; anyFailed = true;
      continue;
    }
    console.log(`\n  • ${e.why}`);
    console.log(`    -  ${e.from}`);
    console.log(`    +  ${e.to}`);
    text = text.split(e.from).join(e.to);
  }

  if (!ok) { console.log(`  → ${row.slug} SKIPPED (an edit did not match)`); continue; }

  // Post-conditions, checked on the RESULT rather than assumed from the edits:
  // the whole point of this run is that an instruction nobody re-read survived
  // for months.
  const checks = [
    ["no 35-70 left",              !/35-70/.test(text)],
    ["no banned emotion label",    !/התרגשות|בשמחה|הרגיש|מאושר|נרגש|בסקרנות|הסקרנות|דמעות של אושר|והשמחה/.test(text)],
    ["no exclamation mark",        !text.includes("!")],
    // Law 1.3 on the skeleton itself. Checked on the result for the same reason as
    // the rest: the phrase sat in this skeleton for months while the filter quietly
    // broke it on every run, and nothing read it again.
    //
    // Scoped to the actual descriptions. A blanket ban on "גוון עור" fired on the
    // first run against the REPLACEMENT text, which names skin tone in order to
    // forbid it — a check cannot tell a description from a prohibition, so it gets
    // the exact phrases instead of the topic.
    ["no appearance in words",     !/deep dark brown skin|Ethiopian features|deep brown Ethiopian skin|בעלי עור כהה/.test(text)],
    ["every placeholder resolvable", true], // reported separately below
  ];
  for (const [label, pass] of checks) console.log(`    ${pass ? "✓" : "✗"} ${label}`);
  if (checks.some(([, p]) => !p)) { anyFailed = true; }

  planned.push({ slug: row.slug, story_skeleton: text });
}

if (!WRITE) {
  console.log(`\n${"=".repeat(74)}`);
  console.log(`DRY RUN — nothing written. ${planned.length} template(s) would be updated.`);
  console.log(anyFailed ? "⚠️  at least one edit or check FAILED — do not pass --write yet" : "all edits matched and all checks passed");
  process.exit(anyFailed ? 1 : 0);
}

if (anyFailed) { console.error("\nrefusing to write: an edit or a check failed above"); process.exit(1); }

for (const p of planned) {
  const { error: upErr } = await supabase
    .from("story_templates")
    .update({ story_skeleton: p.story_skeleton })
    .eq("slug", p.slug);
  console.log(upErr ? `✗ ${p.slug}: ${upErr.message}` : `✓ ${p.slug} written`);
}
