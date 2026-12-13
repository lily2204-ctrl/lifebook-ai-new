// The editor as it now stands: arm B's return shape plus the minimal-change
// instruction. Owner ruling 2026-12-10.
//
// Two parts:
//   1. the merge, proved in BOTH directions, offline and free;
//   2. one live run on Maya's book — the full text before and after, for her eye,
//      and the number she asked to be measured: how many pages the editor touched.
import fs from "fs";
import path from "path";
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";
import {
  buildEditorPrompt, mergeEditedPages, editorPageNotes,
  measure as measureLaw3, measureAgeLanguage, diffWords,
} from "../../law3.js";

let bad = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? "✓" : "✗ BUG"}  ${name}${ok ? "" : `  (קיבלנו ${JSON.stringify(got)}, ציפינו ${JSON.stringify(want)})`}`);
};

const toy = {
  title: "כותרת", subtitle: "תת-כותרת", coverMoment: "a cover moment", outfit: "red coat",
  pages: [
    { text: "עמוד אפס.", imagePrompt: "prompt 0", hands: "holds a kite" },
    { text: "עמוד אחת.", imagePrompt: "prompt 1" },
    { text: "עמוד שתיים.", imagePrompt: "prompt 2" },
  ],
};

console.log("── 1. המיזוג, כיוון א: תשובה טובה ──");
const a = mergeEditedPages(toy, { pages: [{ i: 1, text: "עמוד אחת, מתוקן." }], title: "כותרת חדשה" });
check("העמוד שהוחזר השתנה", a.story.pages[1].text, "עמוד אחת, מתוקן.");
check("שני העמודים האחרים לא נגעו", [a.story.pages[0].text, a.story.pages[2].text], [toy.pages[0].text, toy.pages[2].text]);
check("הכותרת השתנתה ומדווחת ככזו", [a.story.title, a.titleChanged], ["כותרת חדשה", true]);
check("כותרת המשנה לא הוחזרה ולכן לא השתנתה", [a.story.subtitle, a.subtitleChanged], ["תת-כותרת", false]);
check("imagePrompt / hands / coverMoment / outfit — ללא נגיעה",
  [a.story.pages.map(p => p.imagePrompt), a.story.pages[0].hands, a.story.coverMoment, a.story.outfit],
  [["prompt 0", "prompt 1", "prompt 2"], "holds a kite", "a cover moment", "red coat"]);
check("applied מדווח בדיוק עמוד אחד", a.applied, [1]);

console.log("\n── 2. המיזוג, כיוון ב: תשובה רעה ──");
const b = mergeEditedPages(toy, {
  pages: [
    { i: 0, text: "" },                       // ריק
    { i: 2, text: "ראשון" }, { i: 2, text: "שוב" }, // פעמיים
    { i: "אחת", text: "אינדקס לא חוקי" },
    { i: 99, text: "מחוץ לטווח" },
    { i: -1, text: "שלילי" },
  ],
  title: "   ",            // רווחים בלבד
  subtitle: "",            // ריק
  pages_extra: "זבל",
});
b.refused.forEach(r => console.log(`  נדחה: ${r}`));
check("עמוד ריק, כפול, אינדקס לא חוקי, מחוץ לטווח ושלילי — חמישה סירובים", b.refused.length, 5);
check("העמוד הריק נשאר כפי שהיה", b.story.pages[0].text, toy.pages[0].text);
check("בכפול — התשובה הראשונה נצחה", b.story.pages[2].text, "ראשון");
check("כותרת של רווחים לא מוחקת את הכותרת", [b.story.title, b.titleChanged], ["כותרת", false]);
check("כותרת משנה ריקה לא מוחקת", [b.story.subtitle, b.subtitleChanged], ["תת-כותרת", false]);
check("מספר העמודים לא השתנה", b.story.pages.length, toy.pages.length);

console.log("\n── 3. המיזוג, כיוון ג: תשובה ריקה — \"לא היה מה לתקן\" ──");
const c = mergeEditedPages(toy, {});
check("אפס עמודים שונו", c.applied, []);
check("הטקסט זהה למקור", c.story.pages.map(p => p.text), toy.pages.map(p => p.text));
check("זה לא סירוב — פשוט אין מה למזג", c.refused, []);

console.log(`\n${bad ? `✗ ${bad} בדיקות נכשלו — לא מריצים את העורך` : "✓ כל בדיקות המיזוג עברו"}`);
if (bad) process.exit(1);

// ── 4. the live run ────────────────────────────────────────────────────────
if (process.env.RUN_EDITOR !== "true") {
  console.log("\n(הרצה חיה של העורך לא בוצעה — RUN_EDITOR=true כדי להריץ אותה)");
  process.exit(0);
}

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const MODEL = process.env.EDITOR_MODEL || "gpt-6.2-sol";

const { data: rows } = await sb.from("books")
  .select("book_id, child_name, child_age, child_gender, language, generated_book, created_at")
  .order("created_at", { ascending: false }).limit(12);
const row = (rows || []).find(r => r.book_id.startsWith(process.argv[2] || "fb75a10a"))
  || (rows || []).find(r => (r.generated_book?.pages?.length || 0) === 12 && (r.language || "he") === "he");
if (!row) { console.error("no book found"); process.exit(1); }

const story = row.generated_book;
const { child_name: childName, child_age: childAge, child_gender: childGender } = row;
const bookLanguage = row.language || "he";

// The pre-edit measurement goes WITH the story — owner ruling 2026-12-10. Set
// WITH_FINDINGS=false to run the arm without it, which is how the two numbers
// in the report were produced: same book, same model, one variable.
const withFindings = process.env.WITH_FINDINGS !== "false";
const beforeMeasure = measureLaw3(story, childName, childGender, childAge);
const prompt = buildEditorPrompt({
  story, childName, childAge, childGender, bookLanguage,
  measurement: withFindings ? beforeMeasure : null,
});
const notes = editorPageNotes(beforeMeasure, story.pages);
const t0 = Date.now();
const r = await openai.chat.completions.create({
  model: MODEL, response_format: { type: "json_object" },
  messages: [{ role: "user", content: prompt }],
  max_completion_tokens: 16000,
});
const secs = Math.round((Date.now() - t0) / 1000);
const u = r.usage || {};
let parsed = {};
try { parsed = JSON.parse(r.choices?.[0]?.message?.content || "{}"); }
catch (e) { console.error(`unparsable JSON — ${e.message}`); process.exit(1); }

const m = mergeEditedPages(story, parsed);
const edited = m.story;
const before = measureAgeLanguage(story.pages, childAge);
const after  = measureAgeLanguage(edited.pages, childAge);
const l3b = measureLaw3(story,  childName, childGender, childAge);
const l3a = measureLaw3(edited, childName, childGender, childAge);
const d = diffWords(story, edited, childAge);

const lines = [];
const say = s => { console.log(s); lines.push(s); };

say(`ספר ${row.book_id.slice(0, 8)} · ${childName} · גיל ${childAge} · ${childGender} · מודל ${MODEL}`);
say(`פרומפט ${prompt.length} תווים · קלט ${u.prompt_tokens || 0} טוקנים · פלט ${u.completion_tokens || 0} (מתוכם חשיבה ${u.completion_tokens_details?.reasoning_tokens || 0}) · ${secs} שניות`);
say("");
say(`ממצאי הבודק שנמסרו לעורך: ${withFindings
  ? (notes.trustworthy
      ? `${notes.byPage.size} עמודים עם ממצא${notes.byPage.size ? ` (${[...notes.byPage.keys()].sort((a, b) => a - b).join(", ")})` : ""} · ${notes.clean.length} עמודים הוצהרו נקיים`
      : `${notes.byPage.size} עמודים עם ממצא · ללא רשימת נקיים (${notes.unplaced.join("; ")})`)
  : "לא נמסרו (WITH_FINDINGS=false)"}`);
say("");
say(`עמודים שהעורך שינה: ${m.applied.length}/${story.pages.length}${m.applied.length ? ` — ${m.applied.join(", ")}` : ""}`);
// The number the whole ruling is about: a page the checker called clean and the
// editor rewrote anyway. Counted on its own, because "8 pages changed" does not
// say whether the eight were the ones that needed it.
if (withFindings && notes.trustworthy) {
  const touchedClean = m.applied.filter(i => notes.clean.includes(i));
  const touchedFlagged = m.applied.filter(i => !notes.clean.includes(i));
  say(`  מהם עמודים שהבודק הצהיר עליהם נקיים: ${touchedClean.length}${touchedClean.length ? ` — ${touchedClean.join(", ")}` : ""}`);
  say(`  מהם עמודים שהיה בהם ממצא: ${touchedFlagged.length}/${notes.byPage.size}${touchedFlagged.length ? ` — ${touchedFlagged.join(", ")}` : ""}`);
}
say(`כותרת: ${m.titleChanged ? `שונתה — "${story.title}" → "${edited.title}"` : `ללא שינוי ("${edited.title}")`}`);
say(`כותרת משנה: ${m.subtitleChanged ? `שונתה — "${story.subtitle}" → "${edited.subtitle}"` : "ללא שינוי"}`);
if (m.refused.length) say(`נדחו במיזוג: ${m.refused.join(" | ")}`);
say(`מילים שיצאו (${d.removed.length}): ${d.removed.join(", ") || "—"}`);
say(`מילים שנכנסו (${d.added.length}): ${d.added.join(", ") || "—"}`);
say(`מילים קשות ${before.hard.length} → ${after.hard.length} · משפטים ארוכים ${before.tooLong.length} → ${after.tooLong.length} · ממוצע משפט ${before.mean} → ${after.mean}`);
say(`חוק 3 לפני:  ${l3b.blocking ? "PASS" : `FAIL — ${l3b.failures.join("; ")}`}`);
say(`חוק 3 אחרי:  ${l3a.blocking ? "PASS" : `FAIL — ${l3a.failures.join("; ")}`}`);
say("");

// The first run of this script counted only pages whose FIRST WORD is "היא" or
// "הוא", reported 0, and missed page 11 — which the editor had rewritten to
// "כשהגיעה למטבח, היא פתחה", losing the hero's name from the page altogether.
// A count that a violation can walk around measures nothing. So the count is
// now the certain one: a page that HAD the name and no longer does.
const hasName  = t => new RegExp(`(?<![א-ת])${childName}(?![א-ת])`).test(String(t || ""));
const lostName = story.pages.map((p, i) => i).filter(i => hasName(story.pages[i].text) && !hasName(edited.pages[i].text));
const opensPronoun = ps => ps.map((p, i) => ({ i, first: String(p.text || "").trim().split(/\s+/)[0] }))
  .filter(x => ["היא", "הוא"].includes(x.first)).map(x => x.i);
say(`עמודים שאיבדו את השם "${childName}" לגמרי: ${lostName.join(", ") || "—"}`);
say(`עמודים שנפתחים במילה "היא"/"הוא" — לפני: ${opensPronoun(story.pages).join(", ") || "—"} · אחרי: ${opensPronoun(edited.pages).join(", ") || "—"}`);
say(`עמודים שהשם מופיע בהם — לפני: ${story.pages.filter(p => hasName(p.text)).length}/${story.pages.length} · אחרי: ${edited.pages.filter(p => hasName(p.text)).length}/${story.pages.length}`);
const quotesBefore = story.pages.filter(p => /["״]/.test(String(p.text))).length;
const quotesAfter  = edited.pages.filter(p => /["״]/.test(String(p.text))).length;
say(`עמודים שיש בהם דיאלוג — לפני: ${quotesBefore} · אחרי: ${quotesAfter}`);
say("");

say("── הטקסט המלא, עמוד מול עמוד ──");
for (let i = 0; i < story.pages.length; i++) {
  const o = String(story.pages[i].text || "").trim();
  const x = String(edited.pages[i].text || "").trim();
  say(`עמוד ${i}${o === x ? "  (ללא שינוי)" : "  ← שונה"}`);
  say(`  לפני: ${o}`);
  if (o !== x) say(`  אחרי: ${x}`);
  say("");
}

const out = path.join(import.meta.dirname, `editor-minimal-${row.book_id.slice(0, 8)}-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`);
fs.writeFileSync(out, lines.join("\n"), "utf8");
console.log(`נכתב ל-${out}`);
