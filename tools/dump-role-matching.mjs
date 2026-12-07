// Proves the Hebrew whole-word role matcher: ordinary words that merely CONTAIN
// a role no longer fire, and real mentions of a role still do.
//
// Owner requirement 2026-12-06: "ריצה יבשה עם כל המילים שמצאת (אחרי, אחת, אחד,
// לאחר וכו'), ולהראות לי שאף אחת לא מדליקה תפקיד, ושעמוד עם 'אחות' או 'האח' כן
// מדליק."
//
// The matcher is EXTRACTED from server.js by source text, not re-typed. A
// re-typed regex is a different regex, and the defect being fixed here was a
// substring test nobody re-read for months.
//
// Costs nothing — no model call, no DB write.
//
// Usage (from the repo root):
//   node tools/dump-role-matching.mjs

import fs from "node:fs";

const LINES = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8").split("\n");

const start = LINES.findIndex((l) => l.includes("const HEBREW_ROLE_MAP = {"));
const end   = LINES.findIndex((l, i) => i > start && l.includes("]);"));
if (start === -1 || end === -1) throw new Error("could not locate the role matcher in server.js");
const block = LINES.slice(start, end + 1).join("\n");
console.log(`[server.js:${start + 1}-${end + 1} extracted verbatim]\n`);

const roleMatchers = new Function(block + "\nreturn roleMatchers;")();
console.log("roles, in the order they are tested (longest first):");
console.log("  " + roleMatchers.map(([r]) => r).join(", ") + "\n");

// Every word reported in the 2026-12-06 audit, plus more of the same shape, plus
// the cases that MUST still fire. Grouped by what each is supposed to do, so a
// regression cannot be read as a pass.
const MUST_NOT_FIRE = [
  // the words from the audit
  "אחרי", "אחת", "אחד", "לאחר", "אחורה", "אחראי", "אחרון", "אחיזה", "אחר כך",
  // the same trap in running prose, which is how it actually reaches the model
  "אחרי הצהריים הוא יצא לגינה",
  "היא בחרה עוגייה אחת והחזיקה אותה",
  "לאחר שהשמש שקעה הם נכנסו הביתה",
  "הוא הסתכל אחורה וראה את העפיפון",
  "אחר כך הם שתו מים",
  "הוא לקח אחיזה חזקה בחוט",
  // other roles hidden inside ordinary words
  "אמאי", "סבאות", "אבאל'ה",
  "מסביב לשולחן היו כיסאות",            // contains "סב" but not the role "סבא"
  "האבטיח היה גדול",                     // starts with ה+אב, not the role "אבא"
  "הם אמרו שלום",                        // contains "אמר", not "אמא"
  "נאמר לו לחכות",
];

const MUST_FIRE = [
  ["אחות",            "achot"],
  ["האח",             "ach"],
  ["אח",              "ach"],
  ["האחות שלו צחקה",  "achot"],
  ["והאח הקטן ישב",   "ach"],
  ["סבא",             "saba"],
  ["הסבא סיפר",       "saba"],
  ["ולסבתא היה סיפור","savta"],
  ["אמא קראה לו",     "ima"],
  ["אבא חזר הביתה",   "aba"],
  ["שאבא יחזור",      "aba"],
  ["מאמא קיבל נשיקה", "ima"],
];

function rolesFiredBy(text) {
  return roleMatchers.filter(([, , re]) => re.test(text)).map(([r]) => r);
}

let failures = 0;

console.log("=".repeat(78));
console.log("MUST NOT FIRE — ordinary Hebrew that merely contains a role as a substring");
console.log("=".repeat(78));
for (const text of MUST_NOT_FIRE) {
  const fired = rolesFiredBy(text);
  const ok = fired.length === 0;
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${text.padEnd(34)} → ${ok ? "no role" : "FIRED: " + fired.join(", ")}`);
}

console.log("\n" + "=".repeat(78));
console.log("MUST FIRE — a real mention of the role, bare and with Hebrew prefixes");
console.log("=".repeat(78));
for (const [text, expectKey] of MUST_FIRE) {
  const fired = roleMatchers.filter(([, , re]) => re.test(text));
  const keys = fired.map(([, k]) => k);
  const ok = keys.includes(expectKey);
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${text.padEnd(34)} → ${keys.length ? keys.join(", ") : "NOTHING"}   (wanted ${expectKey})`);
}

// The old behaviour, for comparison — so the run shows what changed rather than
// only that it is now correct.
console.log("\n" + "=".repeat(78));
console.log('WHAT THE OLD `pageText.includes(role)` DID to the same words');
console.log("=".repeat(78));
for (const text of MUST_NOT_FIRE) {
  const old = roleMatchers.filter(([r]) => text.includes(r)).map(([r]) => r);
  if (old.length) console.log(`  ✗ ${text.padEnd(34)} → fired: ${old.join(", ")}`);
}

console.log("\n" + "=".repeat(78));
console.log(failures ? `✗ ${failures} case(s) FAILED` : `✓ all ${MUST_NOT_FIRE.length + MUST_FIRE.length} cases correct`);
process.exit(failures ? 1 : 0);
