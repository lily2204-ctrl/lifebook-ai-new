// The narrow repair round, measured offline — no model call, no money.
// 1. how much smaller the prompt is
// 2. the merge, proved in BOTH directions: a good answer applies, a bad answer
//    is refused and cannot damage a page nobody asked about.
import { createClient } from "@supabase/supabase-js";
import { buildFixWordsPrompt, measureAgeLanguage, mergeRepairedPages, pageIndexes, findSoundWords } from "../../law3.js";

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data, error } = await sb.from("books")
  .select("book_id, child_age, child_name, generated_book")
  .eq("book_id", process.argv[2] || "fb75a10a-0f5e-4ad1-9b0f-4b2f0a7a4d6e").maybeSingle();

let story, childAge, childName;
if (error || !data) {
  // Fall back to the newest book with 12 pages.
  const { data: rows } = await sb.from("books")
    .select("book_id, child_age, child_name, generated_book")
    .order("created_at", { ascending: false }).limit(10);
  const row = (rows || []).find(r => (r.generated_book?.pages?.length || 0) === 12);
  if (!row) { console.error("no 12-page book found"); process.exit(1); }
  story = row.generated_book; childAge = row.child_age; childName = row.child_name;
  console.log(`book ${row.book_id.slice(0, 8)}  child=${childName}  age=${childAge}\n`);
} else {
  story = data.generated_book; childAge = data.child_age; childName = data.child_name;
  console.log(`book ${data.book_id.slice(0, 8)}  child=${childName}  age=${childAge}\n`);
}

const al     = measureAgeLanguage(story.pages, childAge);
const sounds = findSoundWords(story.pages, childName);
// If this stored book is clean, invent one finding so there is something to measure.
let hard = al.hard, tooLong = al.tooLong;
if (!hard.length && !tooLong.length && !sounds.length) {
  const s = String(story.pages[2].text).split(/(?<=[.!?])\s+/)[0];
  tooLong = [{ i: 2, w: s.split(/\s+/).length, s }];
  console.log(`(the stored text is clean — one finding invented on page 2 so the shapes can be measured)\n`);
}

const args = { story, hard, ambiguous: al.hardAmbiguous, sounds, tooLong, childAge, bookLanguage: "he" };
const asked = pageIndexes(args);
const now   = buildFixWordsPrompt(args);
const whole = JSON.stringify(story, null, 1);
const textOnly = asked.map(i => story.pages[i].text).join("");

console.log("── 1. the prompt ──");
console.log(`pages asked about     ${asked.join(", ")}`);
console.log(`new prompt            ${now.length} chars`);
console.log(`the story JSON it no longer carries   ${whole.length} chars`);
console.log(`the page text it does carry           ${textOnly.length} chars`);
console.log(`saved                 ${whole.length - textOnly.length} chars (~${Math.round((whole.length - textOnly.length) / 4)} tokens of input, and the same again on the way back out)`);
console.log(`the new prompt still contains the story JSON? ${now.includes('"imagePrompt"') ? "YES — BUG" : "no"}`);
console.log(`it contains the asked pages' text?            ${asked.every(i => now.includes(String(story.pages[i].text).trim())) ? "yes" : "NO — BUG"}`);
const unasked = story.pages.map((p, i) => i).filter(i => !asked.includes(i));
console.log(`it leaks a page nobody asked about?           ${unasked.some(i => now.includes(String(story.pages[i].text).trim().slice(0, 40))) ? "YES — BUG" : "no"}`);

console.log("\n── 2. the merge, direction A: a good answer ──");
const good = { pages: asked.map(i => ({ i, text: `תוקן ${i}.` })) };
const a = mergeRepairedPages(story, good, asked);
console.log(`applied ${JSON.stringify(a.applied)}  refused ${JSON.stringify(a.refused)}  missing ${JSON.stringify(a.missing)}`);
console.log(`asked pages changed?      ${asked.every(i => a.story.pages[i].text === `תוקן ${i}.`) ? "yes" : "NO — BUG"}`);
console.log(`other pages untouched?    ${unasked.every(i => a.story.pages[i].text === story.pages[i].text) ? "yes" : "NO — BUG"}`);
console.log(`imagePrompts untouched?   ${story.pages.every((p, i) => a.story.pages[i].imagePrompt === p.imagePrompt) ? "yes" : "NO — BUG"}`);
console.log(`title/coverMoment/outfit untouched? ${a.story.title === story.title && a.story.coverMoment === story.coverMoment && a.story.outfit === story.outfit ? "yes" : "NO — BUG"}`);

console.log("\n── 3. the merge, direction B: a bad answer ──");
const bad = { pages: [
  { i: unasked[0], text: "עמוד שלא ביקשנו" },          // not asked about
  { i: asked[0], text: "" },                            // empty
  { i: asked[0], text: "ראשון" }, { i: asked[0], text: "שוב" }, // twice
  { i: "שתיים", text: "אינדקס לא חוקי" },               // not a number
  { i: 999, text: "מחוץ לטווח" },                       // out of range
] };
const b = mergeRepairedPages(story, bad, asked);
console.log(`applied ${JSON.stringify(b.applied)}  missing ${JSON.stringify(b.missing)}`);
b.refused.forEach(r => console.log(`  refused: ${r}`));
console.log(`the unasked page was protected? ${b.story.pages[unasked[0]].text === story.pages[unasked[0]].text ? "yes" : "NO — BUG"}`);
console.log(`the duplicate's FIRST answer won? ${b.story.pages[asked[0]].text === "ראשון" ? "yes" : "NO — BUG"}`);
console.log(`page count unchanged? ${b.story.pages.length === story.pages.length ? "yes" : "NO — BUG"}`);

console.log("\n── 4. an empty answer ──");
const c = mergeRepairedPages(story, {}, asked);
console.log(`applied ${JSON.stringify(c.applied)} (0 means the round is discarded and the text is kept)  missing ${JSON.stringify(c.missing)}`);
