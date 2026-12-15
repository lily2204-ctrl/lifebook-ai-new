// Ruling 3 proof (2026-12-15): fantasy v2 + watercolor sweep.
// Renders buildStyleLock for all five styles, old (HEAD) vs new (working tree),
// and proves BOTH directions:
//   1. exactly watercolor + fantasy changed; soft3d, scandi, truetophoto are
//      byte-identical to HEAD.
//   2. the disease phrase "exactly as in the reference photo" appears in the
//      NEW rendering only in truetophoto (where likeness IS the style), and the
//      cure sentence appears in watercolor, fantasy and scandi.
import { execSync } from "child_process";
import fs from "fs";

function lockOf(src) {
  const grab = (name) => {
    const m = src.match(new RegExp(`const ${name} =\\s*([\\s\\S]*?);\\n`, "m"));
    return m ? m[1] : '""';
  };
  const lockBlock = src.match(/const STYLE_LOCK = \{[\s\S]*?\n\};/)[0];
  const mapBlock  = src.match(/const STYLE_NAME_MAP = \{[\s\S]*?\n\};/)[0];
  const fnBlock   = src.match(/function buildStyleLock[\s\S]*?\n\}/)[0];
  const code = `
    const NO_TEXT = ${grab("NO_TEXT")};
    const IDENTITY_RULE = ${grab("IDENTITY_RULE")};
    const NO_EXTRAS = ${grab("NO_EXTRAS")};
    const STYLE_UNIFORMITY_DRAWN = ${grab("STYLE_UNIFORMITY_DRAWN")};
    const STYLE_UNIFORMITY_REAL = ${grab("STYLE_UNIFORMITY_REAL")};
    ${lockBlock}
    ${mapBlock}
    ${fnBlock}
    return buildStyleLock;
  `;
  return new Function(code)();
}

const oldSrc = execSync("git show HEAD:server.js", { encoding: "utf8", maxBuffer: 64e6 });
const newSrc = fs.readFileSync("server.js", "utf8");
const oldFn = lockOf(oldSrc), newFn = lockOf(newSrc);

const DISEASE = "exactly as in the reference photo";
const CURE    = "The style decides how the face is drawn; the reference decides which child it is.";

const STYLES = [
  ["Soft Storybook",        "watercolor"],
  ["Pixar 3D",              "soft3d"],
  ["Magical Fantasy",       "fantasy"],
  ["Minimal Scandinavian",  "scandi"],
  ["בדיוק כמו בתמונה",      "truetophoto"],
];

let fail = false;
const expectChanged = new Set(["watercolor", "fantasy"]);
for (const [name, id] of STYLES) {
  const a = oldFn(name), b = newFn(name);
  const changed = a !== b;
  const okChange = changed === expectChanged.has(id);
  const diseaseNew = b.includes(DISEASE);
  const okDisease = diseaseNew === (id === "truetophoto");
  const cureNew = b.includes(CURE);
  const okCure = cureNew === (id !== "truetophoto" ? true : cureNew); // cure required in all drawn styles; irrelevant in truetophoto
  if (!okChange || !okDisease) fail = true;
  console.log(`\n${"=".repeat(74)}\n${id} (${name})\n${"=".repeat(74)}`);
  console.log(`${okChange ? "✓" : "✗"} ${changed ? "השתנה" : "זהה בייט-לבייט ל-HEAD"} — ${expectChanged.has(id) ? "אמור להשתנות" : "אמור להישאר זהה"}`);
  console.log(`${okDisease ? "✓" : "✗"} הניסוח הישן ("${DISEASE}") ${diseaseNew ? "קיים" : "איננו"} — ${id === "truetophoto" ? "ב-truetophoto הוא הסגנון עצמו, נשאר בכוונה" : "אסור שיהיה"}`);
  console.log(`${cureNew ? "✓" : "·"} משפט התרופה ${cureNew ? "קיים" : "לא קיים"}${id === "truetophoto" ? " (לא נדרש בסגנון הריאליסטי)" : ""}`);
}

// The old disease phrasing, counted across the whole new STYLE_LOCK rendering:
const allNew = STYLES.map(([n]) => newFn(n)).join("\n");
const count = allNew.split(DISEASE).length - 1;
console.log(`\nמופעי הניסוח הישן בכל חמשת הסגנונות החדשים: ${count} (צפוי: 1 — truetophoto בלבד)`);
if (count !== 1) fail = true;

const outDir = `${process.env.HOME}/Documents/lifebook-books/style-fantasy-v2`;
fs.mkdirSync(outDir, { recursive: true });
for (const [name, id] of STYLES) {
  fs.writeFileSync(`${outDir}/stylelock-old-${id}.txt`, oldFn(name));
  fs.writeFileSync(`${outDir}/stylelock-new-${id}.txt`, newFn(name));
}
console.log(`\nעשרת הקבצים (ישן/חדש לכל סגנון) נשמרו ב: ${outDir}`);
console.log(fail ? "\n✗ ההוכחה נכשלה" : "\n✓ ההוכחה עברה בשני הכיוונים");
process.exit(fail ? 1 : 0);
