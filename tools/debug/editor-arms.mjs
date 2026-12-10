// The controlled experiment the owner asked for before any implementation:
// "העורך מחזיר רק מה שהשתנה — קודם ניסוי מבוקר: אותו ספר, שתי זרועות, משתנה אחד."
//
// Same book, same editor model, same rules text — ONE variable: what the model
// is asked to send back.
//   arm A (today)  the whole story JSON in, the whole story JSON out
//   arm B (candidate) the page texts in, and only the pages it CHANGED out
//
// The rules half of the prompt is not retyped here. It is taken from
// buildEditorPrompt's own output and cut at "הסיפור:", so both arms carry
// byte-identical instructions and the only difference is the payload and the
// return shape. That is what makes it one variable instead of two.
//
// Writes both edited texts to a dated file for the owner's eye. She decides.
import fs from "fs";
import path from "path";
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";
import {
  buildEditorPrompt, mergeEditedText, mergeRepairedPages,
  measure as measureLaw3, measureAgeLanguage, diffWords, formatMeasurement,
} from "../../law3.js";

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const MODEL = process.env.EDITOR_MODEL || "gpt-6.2-sol";

const { data: rows } = await sb.from("books")
  .select("book_id, child_name, child_age, child_gender, language, generated_book, created_at")
  .order("created_at", { ascending: false }).limit(12);
const row = (rows || []).find(r => (r.generated_book?.pages?.length || 0) === 12 && (r.language || "he") === "he");
if (!row) { console.error("no 12-page Hebrew book found"); process.exit(1); }

const story      = row.generated_book;
const childName  = row.child_name;
const childAge   = row.child_age;
const childGender= row.child_gender;
const bookLanguage = row.language || "he";
console.log(`ספר ${row.book_id.slice(0, 8)} · ${childName} · גיל ${childAge} · ${childGender}\n`);

// The shared half, cut from the live prompt builder so it cannot drift.
const armAFull = buildEditorPrompt({ story, childName, childAge, childGender, bookLanguage });
const CUT = "\nהסיפור:\n";
const at = armAFull.indexOf(CUT);
if (at < 0) { console.error("could not find the payload boundary in buildEditorPrompt — the experiment would not be controlled"); process.exit(1); }
const head = armAFull.slice(0, at);

const armA = armAFull;
const armB = `${head}
עמודי הסיפור:
${story.pages.map((p, i) => `  עמוד ${i}: "${String(p.text || "").trim()}"`).join("\n")}
  כותרת: "${story.title || ""}"
  כותרת משנה: "${story.subtitle || ""}"

החזירי JSON ובו **רק מה ששינית**, בדיוק במבנה הזה:
{"title":"<רק אם שינית>","subtitle":"<רק אם שינית>","pages":[{"i":<מספר העמוד>,"text":"<הטקסט המלא של העמוד אחרי התיקון>"}]}
עמוד שלא שינית בו אף מילה — אל תחזירי אותו כלל. לא שינית כותרת — אל תחזירי אותה. בלי שום שדה נוסף.`;

async function run(label, prompt) {
  const t0 = Date.now();
  const r = await openai.chat.completions.create({
    model: MODEL, response_format: { type: "json_object" },
    messages: [{ role: "user", content: prompt }],
    max_completion_tokens: 16000,
  });
  const secs = Math.round((Date.now() - t0) / 1000);
  const u = r.usage || {};
  let parsed = {};
  try { parsed = JSON.parse(r.choices?.[0]?.message?.content || "{}"); } catch (e) { console.error(`${label}: unparsable JSON — ${e.message}`); }
  return {
    label, secs, parsed,
    promptChars: prompt.length,
    inTok: u.prompt_tokens || 0,
    outTok: u.completion_tokens || 0,
    reasonTok: u.completion_tokens_details?.reasoning_tokens || 0,
  };
}

const [a, b] = [await run("A", armA), await run("B", armB)];

// Arm A merges the way production merges. Arm B merges through
// mergeRepairedPages with every page allowed, plus the two title fields.
const editedA = mergeEditedText(story, a.parsed);
const mB = mergeRepairedPages(story, b.parsed, story.pages.map((_, i) => i));
const editedB = {
  ...mB.story,
  title:    (typeof b.parsed?.title    === "string" && b.parsed.title.trim())    ? b.parsed.title    : story.title,
  subtitle: (typeof b.parsed?.subtitle === "string" && b.parsed.subtitle.trim()) ? b.parsed.subtitle : story.subtitle,
};

const before = measureAgeLanguage(story.pages, childAge);
const law3Before = measureLaw3(story, childName, childGender, childAge);
const lines = [];
const say = s => { console.log(s); lines.push(s); };

say(`ספר ${row.book_id.slice(0, 8)} · ${childName} · גיל ${childAge} · ${childGender} · מודל ${MODEL}`);
say(`לפני עריכה: ${before.hard.length} מילים קשות, ${before.tooLong.length} משפטים ארוכים · חוק 3 ${law3Before.blocking ? "PASS" : `FAIL — ${law3Before.failures.join("; ")}`}`);
say("");
say("── המספרים ──");
say(`                          זרוע A (היום)   זרוע B (מועמדת)`);
const col = (x, y) => `${String(x).padEnd(15)} ${y}`;
say(`אורך הפרומפט (תווים)     ${col(a.promptChars, b.promptChars)}`);
say(`טוקני קלט                ${col(a.inTok, b.inTok)}`);
say(`טוקני פלט                ${col(a.outTok, b.outTok)}`);
say(`מתוכם חשיבה              ${col(a.reasonTok, b.reasonTok)}`);
say(`שניות                    ${col(a.secs, b.secs)}`);
say("");

for (const [arm, res, edited] of [["A", a, editedA], ["B", b, editedB]]) {
  const d = diffWords(story, edited, childAge);
  const after = measureAgeLanguage(edited.pages, childAge);
  const l3 = measureLaw3(edited, childName, childGender, childAge);
  const changedPages = story.pages.map((p, i) => i).filter(i => (story.pages[i].text || "") !== (edited.pages[i].text || ""));
  say(`── זרוע ${arm} ──`);
  say(`עמודים שהשתנו: ${changedPages.length ? changedPages.join(", ") : "—"}  (מתוך 12)`);
  say(`מילים שיצאו: ${d.removed.join(", ") || "—"}`);
  say(`מילים שנכנסו: ${d.added.join(", ") || "—"}`);
  say(`מילים קשות ${before.hard.length} → ${after.hard.length} · משפטים ארוכים ${before.tooLong.length} → ${after.tooLong.length}`);
  say(`חוק 3: ${l3.blocking ? "PASS" : `FAIL — ${l3.failures.join("; ")}`}`);
  if (arm === "B") {
    say(`עמודים שזרוע B בחרה להחזיר: ${(b.parsed?.pages || []).map(p => p.i).join(", ") || "—"}`);
    if (mB.refused.length) say(`נדחו במיזוג: ${mB.refused.join(" | ")}`);
  }
  say(`כותרת: "${edited.title}"${edited.title !== story.title ? "   (שונתה)" : ""}`);
  say("");
}

say("── הטקסט, עמוד מול עמוד ──");
say("(רק עמודים שלפחות זרוע אחת שינתה)");
say("");
for (let i = 0; i < story.pages.length; i++) {
  const o = String(story.pages[i].text || "").trim();
  const x = String(editedA.pages[i].text || "").trim();
  const y = String(editedB.pages[i].text || "").trim();
  if (o === x && o === y) continue;
  say(`עמוד ${i}`);
  say(`  מקור: ${o}`);
  say(`  A:    ${x === o ? "(ללא שינוי)" : x}`);
  say(`  B:    ${y === o ? "(ללא שינוי)" : y}`);
  say("");
}

const out = path.join(import.meta.dirname, `editor-arms-${row.book_id.slice(0, 8)}-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`);
fs.writeFileSync(out, lines.join("\n"), "utf8");
console.log(`\nנכתב ל-${out}`);
