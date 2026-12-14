// What is the "72% the same scene" actually made of?
//
// The gate reported "pages 10 and 11 are 72% the same scene" on book 58ed6731
// and I dismissed it as an artefact of the injected consistency text. The owner
// found by eye that the pages really do repeat. Before changing the number I
// have to know which words produced it: if they are injection, the number was
// noise that happened to land on a true pair; if they are scene words, the
// number was right and so was the gate.
//
// Prints, for every pair: the overlap as the live gate computes it, the overlap
// with the engine's own injected spans removed, and the shared words of each —
// so the difference can be read, not asserted.
//
// Free: reads Supabase only. No model call.
//   node --env-file=.env tools/debug/overlap-anatomy.mjs 58ed6731
import { createClient } from "@supabase/supabase-js";

const PREFIX = process.argv[2] || "58ed6731";
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data: rows } = await sb.from("books")
  .select("book_id, generated_book, created_at")
  .order("created_at", { ascending: false }).limit(40);
const row = (rows || []).find(r => r.book_id.startsWith(PREFIX));
if (!row) { console.error(`no book starting with ${PREFIX}`); process.exit(1); }
const pages = row.generated_book?.pages || [];

// A copy of the live gate's word list and arithmetic, so the "before" column is
// the real number and not a reconstruction of it.
const BOILERPLATE = new Set([
  "the", "and", "with", "her", "his", "she", "for", "into", "from", "that",
  "this", "are", "was", "were", "has", "have", "not", "but", "all", "out",
  "illustration", "illustrations", "image", "picture", "scene", "style",
  "storybook", "children", "childrens", "book", "page", "render", "rendered",
  "rendering", "digital", "art", "artwork", "painting", "painted", "pixar",
  "disney", "soft", "cinematic", "lighting", "light", "colour", "color",
  "colours", "colors", "detailed", "detail", "quality", "high", "beautiful",
  "warm", "gentle", "same", "child", "character", "girl", "boy", "kid",
  "text", "letters", "words", "numbers", "writing", "captions", "labels",
  "speech", "bubbles", "any", "kind", "inside", "shot", "wide", "close",
  "establishing", "full", "body", "medium", "camera", "view", "angle",
]);
const words = s => new Set(String(s).toLowerCase().replace(/[^a-z\s-]/g, " ")
  .split(/[\s-]+/).filter(w => w.length > 2 && !BOILERPLATE.has(w)));
const ov = (a, b) => {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return { pct: 0, shared: [] };
  const shared = [...A].filter(w => B.has(w));
  return { pct: shared.length / Math.min(A.size, B.size), shared };
};

// The candidate: remove the three spans this engine splices in itself.
const KEEP_BLOCK = /\u2063?\[\[keep\]\][\s\S]*?\[\[\/keep\]\]\u2063?/g;
const OUTFIT_SENTENCE = /\bThe hero is wearing\b[^.!?]*[.!?]?/gi;
const HANDS_SENTENCE = /\bThe hero's hands are\b[^.!?]*[.!?]?/gi;
const sceneOnly = s => String(s ?? "")
  .replace(KEEP_BLOCK, " ").replace(OUTFIT_SENTENCE, " ").replace(HANDS_SENTENCE, " ");

const P = pages.map(p => String(p?.imagePrompt || ""));

console.log(`ספר ${row.book_id} · ${P.length} עמודים\n`);
console.log("── כמה מכל הנחיה היא טקסט שהמנוע עצמו הדביק ──");
P.forEach((p, i) => {
  const a = words(p).size, b = words(sceneOnly(p)).size;
  console.log(`  עמ' ${String(i).padStart(2)}: ${String(p.length).padStart(4)} תווים → ${String(sceneOnly(p).trim().length).padStart(4)} · מילות תוכן ${String(a).padStart(3)} → ${String(b).padStart(3)}  (${Math.round(100 * (1 - b / a))}% מהמילים היו הזרקה)`);
});
console.log("");

const pairs = [];
for (let i = 0; i < P.length; i++) {
  for (let j = i + 1; j < P.length; j++) {
    pairs.push({ i, j, before: ov(P[i], P[j]), after: ov(sceneOnly(P[i]), sceneOnly(P[j])) });
  }
}
const worstBefore = pairs.reduce((a, b) => (b.before.pct > a.before.pct ? b : a));
const worstAfter = pairs.reduce((a, b) => (b.after.pct > a.after.pct ? b : a));

console.log("── כל 66 הזוגות, לפני ואחרי ──");
[...pairs].sort((x, y) => y.before.pct - x.before.pct).forEach(p => {
  const f = n => `${String(Math.round(n * 100)).padStart(3)}%`;
  console.log(`  ${String(p.i).padStart(2)}↔${String(p.j).padStart(2)}  לפני ${f(p.before.pct)}  אחרי ${f(p.after.pct)}   ${p.before.pct > 0.6 ? "⚠ נורה" : "  "} ${p.after.pct > 0.6 ? "⚠ עדיין נורה" : ""}`);
});
console.log("");
console.log(`  הזוג הגרוע לפני: ${worstBefore.i}↔${worstBefore.j} ב-${Math.round(worstBefore.before.pct * 100)}%`);
console.log(`  הזוג הגרוע אחרי: ${worstAfter.i}↔${worstAfter.j} ב-${Math.round(worstAfter.after.pct * 100)}%`);
console.log("");

console.log("── 10 ↔ 11, המילים עצמן ──");
const t = pairs.find(p => p.i === 10 && p.j === 11);
console.log(`  לפני (${Math.round(t.before.pct * 100)}%): ${t.before.shared.join(" ")}`);
console.log(`  אחרי (${Math.round(t.after.pct * 100)}%): ${t.after.shared.join(" ")}`);
console.log("");
console.log("── הזוגות שהבעלים זיהתה בעין, כמספרים ──");
[[9, 10], [10, 11], [9, 11], [3, 5], [0, 6], [0, 2], [2, 6]].forEach(([i, j]) => {
  const p = pairs.find(x => x.i === i && x.j === j);
  console.log(`  ${i}↔${j}: לפני ${Math.round(p.before.pct * 100)}% · אחרי ${Math.round(p.after.pct * 100)}%`);
});
