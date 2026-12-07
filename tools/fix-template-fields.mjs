// Repairs the JSON columns of story_templates — `variations` and `character_bible`.
//
// Sibling of tools/fix-templates.mjs, which does the same job for the prose
// column `story_skeleton`. Kept separate because the unit of work is different:
// there an edit is a swap inside one long string, here an edit REPLACES one
// value at a known key. A key that stopped existing has to be as loud as a
// string that stopped matching, and that check has no equivalent in the other
// tool.
//
// Owner-approved 2026-12-06:
//
//   allergy-hero.variations.allergyType["אחר"]
//     "אלרגיה ל-{{allergyOther}}" reads "אלרגיה ל-פירות ים" once the placeholder
//     is filled. Natural Hebrew attaches the preposition: "אלרגיה לפירות ים".
//     Visible in the six-option dry run of 2026-12-06 — the five fixed options
//     have no hyphen, so this was the odd one out as well as the wrong one.
//
//   ethiopia-roots.character_bible
//     Law 1.3, decided per role rather than across the board:
//     · Grandparents KEEP their skin tone in words ("deep brown skin") — this is
//       a book about Ethiopian roots and the grandparents' appearance is the
//       subject, not a leak. Facial features go: "traditional Ethiopian
//       features", "high cheekbones", "kind wrinkled face".
//     · Parents take skin AND hair colour from the photograph. They keep a
//       hairSTYLE with no colour ("short hair", "hair tied back"), because that
//       is what keeps a secondary character the same person from page to page.
//     · "Ethiopian" is dropped from the parents: once their skin comes from the
//       photo, an origin label nobody controls contradicts it — a non-Ethiopian
//       child would get "Ethiopian" parents in his own skin tone.
//     · Characters outside the journey get no appearance description at all;
//       "neutral/light skin" is removed rather than reworded.
//
// Default is a dry run that writes nothing. The DB write is behind --write,
// because it edits shared data the repo does not version — the backup in
// tools/debug/template-backup is the only way back.
//
// Usage (from the repo root):
//   node --env-file=.env tools/fix-template-fields.mjs           # dry run
//   node --env-file=.env tools/fix-template-fields.mjs --write   # apply

import { createClient } from "@supabase/supabase-js";

const WRITE = process.argv.includes("--write");
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

// Each edit names the column, the path to the value, the value it expects to
// find, and the value to put there. `from` is checked, never assumed: if the
// current value is anything else the whole template is skipped. That is the same
// refusal discipline as the skeleton tool — a half-applied edit to a prompt is
// worse than none at all.
const EDITS = {
  "allergy-hero": [
    {
      why: "natural Hebrew — the preposition attaches, so 'אלרגיה לפירות ים' not 'אלרגיה ל-פירות ים'",
      column: "variations",
      path: ["allergyType", "אחר"],
      from: "אלרגיה ל-{{allergyOther}} — הגוף של {{childName}} מזהה את {{allergyOther}} כסכנה ומפעיל מגן-על; תאר את התגובה בגובה עיני ילד, ללא הפחדה",
      to:   "אלרגיה ל{{allergyOther}} — הגוף של {{childName}} מזהה את {{allergyOther}} כסכנה ומפעיל מגן-על; תאר את התגובה בגובה עיני ילד, ללא הפחדה",
    },
  ],

  "ethiopia-roots": [
    {
      why: "law 1.3 — facial features out ('traditional Ethiopian features' is implied by the removed phrase; 'high cheekbones', 'kind wrinkled face' are explicit); skin tone stays, reworded",
      column: "character_bible",
      path: ["saba"],
      // No hairstyle added: this entry never had one (a kippah and a beard carry
      // the recognisability instead), and the ruling about keeping a colourless
      // hairstyle was about the PARENTS, whose hair colour is being taken away.
      // Adding one here would be inventing a detail under cover of a repair —
      // caught by this tool on the first dry run, when a `from` describing hair
      // that is not in the value refused to match.
      from: "elderly Ethiopian man ~70, deep brown Ethiopian skin, full rounded white beard, round wire-rimmed glasses, white knit kippah, beige collarless shirt, high cheekbones, kind wrinkled face",
      to:   "elderly Ethiopian man ~70, deep brown skin, full rounded white beard, round wire-rimmed glasses, white knit kippah, beige collarless shirt",
    },
    {
      why: "law 1.3 — skin tone stays (the book's subject), reworded; no facial features",
      column: "character_bible",
      path: ["savta"],
      from: "elderly Ethiopian woman ~65, deep brown Ethiopian skin, white head wrap, colorful traditional dress",
      to:   "elderly Ethiopian woman ~65, deep brown skin, white head wrap, colorful traditional dress",
    },
    {
      // Hair STYLE without colour, owner ruling 2026-12-06: the style is what
      // keeps a secondary character recognisable page to page, the colour is what
      // the photograph decides. dad-hero already works this way.
      why: "law 1.3 — skin and hair colour from the photo; hairstyle (no colour) kept for page-to-page consistency; 'Ethiopian' dropped because an origin label cannot survive a skin tone taken from a photo",
      column: "character_bible",
      path: ["aba"],
      from: "Ethiopian man ~40, deep brown Ethiopian skin, short black hair, blue shirt",
      to:   "man ~40, skin tone and hair colour matching the child in the reference photo, short hair, blue shirt",
    },
    {
      why: "law 1.3 — same as aba; 'tied back' is a style and stays, 'black curly' is colour and texture and goes",
      column: "character_bible",
      path: ["ima"],
      from: "Ethiopian woman ~35, deep brown Ethiopian skin, black curly hair tied back, beige dress",
      to:   "woman ~35, skin tone and hair colour matching the child in the reference photo, hair tied back, beige dress",
    },
    {
      why: "the rule has to state the split it now describes; 'neutral/light skin' removed — characters outside the journey get no appearance at all",
      column: "character_bible",
      path: ["_rule"],
      from: "Any character tied to the journey from Ethiopia = deep brown Ethiopian skin. Any character NOT tied to the journey (teacher, passersby) = neutral/light skin.",
      to:   "Grandparents keep the deep brown skin written in their own entry — this book is about Ethiopian roots, and their appearance is its subject. Parents and siblings take their skin tone and hair colour from the child in the reference photo; they keep only a hairstyle, never a hair colour. No character's facial features are ever described in words. Characters not tied to the journey from Ethiopia (teacher, passersby) get no appearance description at all.",
    },
  ],
};

function getPath(obj, path) {
  let cur = obj;
  for (const k of path) {
    if (cur === null || typeof cur !== "object" || !(k in cur)) return { found: false };
    cur = cur[k];
  }
  return { found: true, value: cur };
}

function setPath(obj, path, value) {
  let cur = obj;
  for (const k of path.slice(0, -1)) cur = cur[k];
  cur[path.at(-1)] = value;
}

const { data: rows, error } = await supabase
  .from("story_templates")
  .select("slug, variations, character_bible");
if (error) { console.error("could not read story_templates:", error.message); process.exit(1); }

let anyFailed = false;
const planned = [];

for (const row of rows) {
  const edits = EDITS[row.slug];
  if (!edits) { console.log(`\n== ${row.slug}: no edits planned`); continue; }

  console.log(`\n${"=".repeat(74)}\n== ${row.slug}\n${"=".repeat(74)}`);
  // Deep copy so a skipped template cannot be half-mutated in memory.
  const next = {
    variations:      structuredClone(row.variations      ?? null),
    character_bible: structuredClone(row.character_bible ?? null),
  };
  const columns = new Set();
  let ok = true;

  for (const e of edits) {
    const label = `${e.column}.${e.path.join(".")}`;
    const { found, value } = getPath(next[e.column], e.path);
    if (!found) {
      console.log(`  ✗ KEY MISSING — ${label}\n     ${e.why}`);
      ok = false; anyFailed = true;
      continue;
    }
    if (value !== e.from) {
      console.log(`  ✗ VALUE DIFFERS — ${label}\n     ${e.why}`);
      console.log(`     expected: ${e.from}`);
      console.log(`     actual:   ${value}`);
      ok = false; anyFailed = true;
      continue;
    }
    console.log(`\n  • ${label}`);
    console.log(`    (${e.why})`);
    console.log(`    -  ${e.from}`);
    console.log(`    +  ${e.to}`);
    setPath(next[e.column], e.path, e.to);
    columns.add(e.column);
  }

  if (!ok) { console.log(`\n  → ${row.slug} SKIPPED (an edit did not match)`); continue; }

  // Post-conditions on the RESULT, not inferred from the edits — the same reason
  // as the skeleton tool: every defect found in these templates had survived for
  // months because nobody re-read the value afterwards.
  // Scoped to the keys that actually reach an image prompt — the six roles in
  // server.js HEBREW_ROLE_MAP. `_rule` is addressed to whoever edits this JSON
  // next and is never sent anywhere, so including it made the first dry run fail
  // on the replacement text itself: the new rule contains the words "facial
  // features" in order to FORBID them. A check cannot tell a description from a
  // prohibition, so it is pointed at the descriptions only.
  const ROLE_KEYS = ["saba", "savta", "ima", "aba", "ach", "achot"];
  const bible = JSON.stringify(
    Object.fromEntries(Object.entries(next.character_bible ?? {}).filter(([k]) => ROLE_KEYS.includes(k)))
  );
  const vars  = JSON.stringify(next.variations ?? "");
  const checks = [
    ["no facial-feature words",     !/cheekbones|wrinkled face|Ethiopian features|facial features/i.test(bible)],
    ["no hair colour on parents",   !/(black|brown|blonde|blond|red|ginger|auburn|golden|dark|light)\s+(curly\s+|wavy\s+|straight\s+)?hair/i.test(bible)],
    ["no 'neutral/light skin'",     !/neutral\/light skin/i.test(bible)],
    ["parents point at the photo",  !next.character_bible || !("aba" in next.character_bible) || /reference photo/.test(next.character_bible.aba)],
    ["no 'ל-{{' hyphen",            !/ל-\{\{/.test(vars)],
  ];
  for (const [l, p] of checks) console.log(`    ${p ? "✓" : "✗"} ${l}`);
  if (checks.some(([, p]) => !p)) anyFailed = true;

  const patch = {};
  for (const c of columns) patch[c] = next[c];
  planned.push({ slug: row.slug, patch });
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
    .update(p.patch)
    .eq("slug", p.slug);
  console.log(upErr ? `✗ ${p.slug}: ${upErr.message}` : `✓ ${p.slug} written (${Object.keys(p.patch).join(", ")})`);
}
