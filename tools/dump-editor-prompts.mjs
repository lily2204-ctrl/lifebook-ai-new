// Writes out the editor prompt and the replacement ("fix words") prompt exactly
// as production builds them, so the owner can read the real instruction before a
// book is run.
//
// It imports buildEditorPrompt / buildFixWordsPrompt from law3.js — the same
// functions server.js calls, with the same argument names — rather than
// re-typing the text into a report. A re-typed prompt agrees with the code on
// the day it is written and drifts the week after, and then the owner has
// approved wording that nothing sends.
//
// Costs nothing: no model is called. The story it renders against is the real
// age-4 story the owner read and approved, loaded from tools/debug.
//
// Usage (from the repo root):
//   node tools/dump-editor-prompts.mjs tools/debug/age-verify-<stamp>.json

import fs from "fs";
import path from "path";
import { buildEditorPrompt, buildFixWordsPrompt, measureAgeLanguage, findSoundWords } from "../law3.js";

const runFile = process.argv[2];
if (!runFile) { console.error("usage: node tools/dump-editor-prompts.mjs <age-verify-*.json>"); process.exit(1); }

const runs = JSON.parse(fs.readFileSync(runFile, "utf8"));
// The saved file is keyed by index, one entry per age, and the ages inside it
// are STRINGS — matching what the DB stores.
const entries = Object.values(runs);

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outDir = path.join(path.dirname(new URL(import.meta.url).pathname), "debug");
const chunks = [];

for (const r of entries) {
  const story = r.written;
  const childAge    = String(r.age);
  const childName   = story.pages?.length ? (r.childName || "איתן") : "איתן";
  const childGender = r.childGender || "ילד";
  const bookLanguage = "he";

  chunks.push(`\n${"=".repeat(78)}\nEDITOR PROMPT — age ${childAge} (buildEditorPrompt, verbatim)\n${"=".repeat(78)}\n`);
  chunks.push(buildEditorPrompt({ story, childName, childAge, childGender, bookLanguage }));

  // The replacement prompt only exists when something was found to replace. On
  // the approved story the checker finds nothing, which would print an empty
  // list and tell the owner nothing about the instruction's shape. So it is
  // rendered twice, both clearly labelled: once against the real story, and
  // once against the same story with a known-hard word spliced into page 0.
  const al     = measureAgeLanguage(story.pages, childAge);
  const sounds = findSoundWords(story.pages);

  chunks.push(`\n${"=".repeat(78)}\nFIX-WORDS PROMPT — age ${childAge}, REAL story as approved\nfound: ${al.hard.length} hard, ${al.hardAmbiguous.length} ambiguous, ${sounds.length} sound word(s)\n${"=".repeat(78)}\n`);
  chunks.push(al.hard.length || al.hardAmbiguous.length || sounds.length
    ? buildFixWordsPrompt({ story, hard: al.hard, ambiguous: al.hardAmbiguous, sounds, childAge, bookLanguage })
    : "(nothing found — in production this stage is SKIPPED entirely and no model is called)");

  // Synthetic demonstration. "להתמודד" is on the hard list; splicing it in is
  // the only way to show the owner the instruction the model would receive.
  const demo = {
    ...story,
    pages: story.pages.map((p, i) => i === 0 ? { ...p, text: p.text + " הוא היה צריך להתמודד עם זה." } : p),
  };
  const dal = measureAgeLanguage(demo.pages, childAge);
  chunks.push(`\n${"=".repeat(78)}\nFIX-WORDS PROMPT — age ${childAge}, SYNTHETIC (one hard word spliced into page 1 on purpose, to show the instruction's shape)\nfound: ${dal.hard.length} hard, ${dal.hardAmbiguous.length} ambiguous\n${"=".repeat(78)}\n`);
  chunks.push(buildFixWordsPrompt({ story: demo, hard: dal.hard, ambiguous: dal.hardAmbiguous, sounds: findSoundWords(demo.pages), childAge, bookLanguage }));
}

const out = path.join(outDir, `prompt-editor-and-fixwords-${stamp}.txt`);
fs.writeFileSync(out, chunks.join("\n"), "utf8");
console.log(`written ${out} (${chunks.join("\n").length} chars). No model was called.`);
