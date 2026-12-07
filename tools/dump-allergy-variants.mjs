// Proves that the allergy name reaches the writer, for every option in the schema.
//
// Owner requirement 2026-12-06, after tools/fix-templates.mjs swapped the dead
// {{allergyVariant}} for {{allergyTypeVariant}}: "לבדוק בריצה יבשה שהשורה יוצאת
// עם שם האלרגיה, לכל שש האפשרויות."
//
// It runs the LIVE buildTemplateStoryPrompt — extracted from server.js by source
// text, not re-implemented here. A re-implementation would be a second copy of
// the substitution logic, and the defect it is checking for was precisely a
// mismatch between two places that were supposed to agree. The extraction is
// printed with its line numbers so the run says which code it tested.
//
// Costs nothing: buildTemplateStoryPrompt reads the template row and returns a
// string. There is no model call anywhere in it.
//
// Usage (from the repo root):
//   node --env-file=.env tools/dump-allergy-variants.mjs

import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { law3Rules, law3SampleBlock } from "../law3.js";

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

// ── Extract the live function, plus the constants it closes over ──────────────
const SRC = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
const LINES = SRC.split("\n");

function find(firstLineStartsWith) {
  const start = LINES.findIndex((l) => l.startsWith(firstLineStartsWith));
  if (start === -1) throw new Error(`could not find: ${firstLineStartsWith}`);
  return start;
}
function slice(start, end, label) {
  if (end === -1) throw new Error(`could not close: ${label}`);
  return { text: LINES.slice(start, end + 1).join("\n"), from: start + 1, to: end + 1 };
}

// Two strategies, because one does not fit both shapes. These constants are
// multi-line string concatenations whose continuation lines end in `" +`, so the
// first line ending in `;` closes them. Counting brackets does NOT work on them:
// the prose contains "(Measured 2026-12-03: ...)", and a balanced pair inside a
// string literal closed OUTFIT_RULE four lines early on the first attempt — a
// truncated constant that then broke the parse at the next statement.
function extractStatement(firstLineStartsWith) {
  const start = find(firstLineStartsWith);
  let end = -1;
  for (let i = start; i < LINES.length; i++) {
    if (LINES[i].trimEnd().endsWith(";")) { end = i; break; }
  }
  return slice(start, end, firstLineStartsWith);
}
// The function closes on brace depth. Braces inside its strings and regexes
// (`{{key}}`, /\{\{(\w+)\}\}/g, `${...}`) all come in pairs, so they cancel.
function extractFunction(firstLineStartsWith) {
  const start = find(firstLineStartsWith);
  let depth = 0, end = -1;
  for (let i = start; i < LINES.length; i++) {
    for (const ch of LINES[i]) { if (ch === "{") depth++; else if (ch === "}") depth--; }
    if (i > start && depth === 0) { end = i; break; }
  }
  return slice(start, end, firstLineStartsWith);
}

const parts = [
  extractStatement("const IDENTITY_POINTER ="),
  extractStatement("const HANDS_RULE ="),
  extractStatement("const OUTFIT_RULE ="),
  extractStatement("const HEBREW_LANGUAGE_RULE ="),
  extractFunction("async function buildTemplateStoryPrompt("),
];
for (const p of parts) {
  console.log(`[server.js:${p.from}-${p.to} extracted verbatim — ${p.text.split("\n")[0].slice(0, 58)}]`);
}

const buildTemplateStoryPrompt = new Function(
  "supabase", "law3Rules", "law3SampleBlock",
  parts.map((p) => p.text).join("\n\n") + "\nreturn buildTemplateStoryPrompt;"
)(supabase, law3Rules, law3SampleBlock);

// ── The options come from the template's own input_schema, not from a list I
// type here: a hard-coded list would pass even if the schema offered a seventh
// option nobody wired up. ─────────────────────────────────────────────────────
const { data: tmpl, error } = await supabase
  .from("story_templates")
  .select("input_schema, variations")
  .eq("slug", "allergy-hero")
  .single();
if (error) { console.error("could not read allergy-hero:", error.message); process.exit(1); }

const field = tmpl.input_schema.fields.find((f) => f.key === "allergyType");
const options = field.options;
console.log(`\nallergyType options in input_schema: ${options.length} — ${options.join(", ")}`);

let failed = 0;
const out = [];

for (const option of options) {
  const inputs = {
    childName: "איתן",
    childAge: 4,
    childGender: "ילד",
    allergyType: option,
    // "אחר" is the only option whose variation text contains a nested
    // {{allergyOther}}, so it is the only one where substitution has to happen
    // twice. Filled with a real value, because an empty one would hide exactly
    // the failure this run is looking for.
    allergyOther: option === "אחר" ? "פירות ים" : "",
  };

  const { prompt } = await buildTemplateStoryPrompt("allergy-hero", inputs, "he");
  const line = prompt.split("\n").find((l) => l.includes("קריפטונייט")) || "";

  // The line is a pass only if the allergy TEXT actually landed in it. Three
  // separate ways it could still be broken, each checked rather than assumed:
  const expected = tmpl.variations.allergyType[option].replace(/\{\{allergyOther\}\}/g, inputs.allergyOther).replace(/\{\{childName\}\}/g, inputs.childName);
  const checks = [
    ["line found",                 Boolean(line)],
    ["allergy text present",       line.includes(expected)],
    ["no empty 'שלו/שלה: .'",      !/שלו\/שלה:\s*\./.test(line)],
    ["no unresolved placeholder",  !/\{\{\w+\}\}/.test(line)],
  ];
  const pass = checks.every(([, c]) => c);
  if (!pass) failed++;

  out.push({ option, line, checks, pass });
}

console.log(`\n${"=".repeat(78)}`);
for (const r of out) {
  console.log(`\n${r.pass ? "✓" : "✗"} ${r.option}`);
  console.log(`   ${r.line.trim()}`);
  console.log(`   ${r.checks.map(([l, c]) => `${c ? "✓" : "✗"} ${l}`).join("   ")}`);
}
console.log(`\n${"=".repeat(78)}`);
console.log(failed ? `✗ ${failed} of ${out.length} option(s) FAILED` : `✓ all ${out.length} options carry the allergy name`);
process.exit(failed ? 1 : 0);
