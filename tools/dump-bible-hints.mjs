// Shows the exact `Character appearances:` string that reaches the image model,
// for every template that has a character_bible, on real page text.
//
// Covers two owner-approved changes of 2026-12-06 at once:
//   · dad-hero: "derived from child photo" is now substituted wherever it
//     appears, not only when it is the whole value — so the image model stops
//     receiving a configuration note as if it described a face.
//   · the Hebrew whole-word role matcher (see tools/dump-role-matching.mjs).
//
// buildBibleHint is EXTRACTED from server.js by source text together with the
// matcher it closes over, not re-implemented. Costs nothing.
//
// Usage (from the repo root):
//   node --env-file=.env tools/dump-bible-hints.mjs

import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const LINES = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8").split("\n");

function report(start, end, findLine) {
  if (start === -1 || end === -1) throw new Error(`could not locate: ${findLine}`);
  console.log(`[server.js:${start + 1}-${end + 1} extracted verbatim — ${findLine}]`);
  return LINES.slice(start, end + 1).join("\n");
}

// The matcher ends at its own `]);`. The builder has to be closed by brace depth
// instead: closing it on the first line that "looks like" its closing brace
// matched an inner block and truncated the function mid-body on the first run.
function extractUntil(findLine, closeLine) {
  const start = LINES.findIndex((l) => l.includes(findLine));
  const end   = LINES.findIndex((l, i) => i > start && l.includes(closeLine));
  return report(start, end, findLine);
}
function extractFunction(findLine) {
  const start = LINES.findIndex((l) => l.includes(findLine));
  let depth = 0, end = -1;
  for (let i = start; i < LINES.length; i++) {
    for (const ch of LINES[i]) { if (ch === "{") depth++; else if (ch === "}") depth--; }
    if (i > start && depth === 0) { end = i; break; }
  }
  return report(start, end, findLine);
}

const matcher = extractUntil("const HEBREW_ROLE_MAP = {", "]);");
const builder = extractFunction("function buildBibleHint(pageText)");

const makeHint = new Function(
  "templateCharacterBible",
  `${matcher}\n${builder}\nreturn buildBibleHint;`
);

// Real page text, in the shape the writing model actually produces for each
// template — including the trap words, so a regression shows up as an invented
// character rather than as a passing test.
const PAGES = {
  "dad-hero": [
    "אבא דני הרים אותו גבוה אל התקרה. איתן צחק.",
    "אמא נתנה לו כוס מים, ואחר כך הוא הלך לישון.",
    "אחרי שלושה ימים הוא סימן עוד קו על הלוח.",
    "הוא צייר ציור וחיכה. אחת, שתיים, שלוש.",
    "האח הקטן זחל על השטיח לידו.",
  ],
  "ethiopia-roots": [
    "סבא יוסף פתח את הספר על השולחן.",
    "סבתא רחל הניחה כוס תה חם לידו.",
    "אבא ואמא הקשיבו מהדלת.",
    "לאחר שהמטוס נגע באדמה, הם ירדו במדרגות.",
  ],
};

const { data: rows, error } = await supabase
  .from("story_templates")
  .select("slug, character_bible");
if (error) { console.error("could not read story_templates:", error.message); process.exit(1); }

let problems = 0;

for (const row of rows) {
  console.log(`\n${"=".repeat(78)}\n== ${row.slug}\n${"=".repeat(78)}`);
  if (!row.character_bible) { console.log("  (no character_bible — nothing to send)"); continue; }

  const buildBibleHint = makeHint(row.character_bible);
  for (const pageText of PAGES[row.slug] || []) {
    const hint = buildBibleHint(pageText);
    console.log(`\n  page: ${pageText}`);
    console.log(`  hint:${hint || "  (none)"}`);

    // Three things that would each be a defect, checked rather than eyeballed.
    const bad = [];
    if (/derived from child photo/i.test(hint)) bad.push("configuration note sent as a description");
    if (/Ethiopian features|cheekbones|wrinkled face/i.test(hint)) bad.push("facial features in words");
    // An invented character: a hint for a role the page text does not really
    // name. Only checked for the roles that are not in the page at all.
    for (const role of ["אח", "אחות", "סבא", "סבתא", "אמא", "אבא"]) {
      if (hint.includes(`${role}:`) && !new RegExp(`(?<![\u05D0-\u05EA])[והלמכבש]{0,3}${role}(?![\u05D0-\u05EA])`).test(pageText)) {
        bad.push(`invented character "${role}"`);
      }
    }
    if (bad.length) { problems++; console.log(`  ✗ ${bad.join(" | ")}`); }
    else console.log("  ✓ clean");
  }
}

console.log(`\n${"=".repeat(78)}`);
console.log(problems ? `✗ ${problems} page(s) produced a defective hint` : "✓ every hint clean");
process.exit(problems ? 1 : 0);
