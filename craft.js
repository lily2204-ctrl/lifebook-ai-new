// craft.js — the craft layer (stage 1 of the fiction fix, owner order 2026-12-20).
//
// Why this module exists, in the owner's words: the writing must move from
// "עמידה באיסורים" to "מלאכת סיפור". The December 2026 flatness investigation
// proved that every BLOCKING check in the pipeline is a prohibition — law 3
// forbids, law 4 forbids, the language gates forbid — and a model optimising
// against prohibitions converges on the safest possible text: short identical
// sentences, the parent's idea scattered as decoration, no moment anybody
// feels. Milan's book passed every gate and was an event list ("X עשה. Y עשה.
// X אמר." — 48 sentences, not one connective between any two of them).
//
// This module is the "yes" side. It does three things:
//   1. craftRules()        — tells the writer what MUST be there (the engine,
//                            the chain, the emotional moment, the music).
//   2. craftSampleBlock()  — one sample page PER AGE BAND, written in the new
//                            spirit, replacing the single age-4 sample.
//   3. measureCraft()      — the gate. Same constitution as the director gate:
//                            hard counts only, doubt NEVER blocks, and a count
//                            satisfied by something invisible is not measuring —
//                            so the writer DECLARES its craft choices in a
//                            "craft" echo object and the gate verifies every
//                            declaration against the page texts themselves.
//
// What this module deliberately does NOT touch (owner's do-not-touch list):
// the prohibition rules in law3.js, rule 14 and the editor (stage 2), the
// titles (stage 3), the director, anything about illustrations.
//
// Blocking policy, owner's words verbatim: "ספק פוסל רק בוודאות; חוסם = כתיבה
// חוזרת אחת עם המשוב, ואם גם היא נכשלת — עצירה רועשת. לא ציון, לא התרשמות —
// רק ודאות." The ONE-rewrite budget is enforced by the caller (server.js);
// this module only measures and formats the feedback.

import { wordRange, sentenceLimits, splitSentences } from "./law3.js";
import { tokenise, coreMatches } from "./variety.js";

// ── the certainty floors ─────────────────────────────────────────────────────
// Every number here was calibrated against the book that triggered this work —
// Milan's 6435ab72 (age 2, 12 pages, 246 words, 48 sentences) — so "certain"
// means "the failing book fails it and a book one honest step better does not".
//
// ENGINE_MIN_PAGES = 4: the prompt demands the engine on ≥4 pages; Milan's
//   declared-in-hindsight engine ("גיבורי על") appears on 3. Below 4 of 12 the
//   engine certainly decorates rather than drives. 4–5 pages is thin but thin
//   is a judgement, and judgements go to the owner's eye, not to a block.
// BINDER_MIN = 4: Milan has ZERO connective-bearing sentences in 48. A chained
//   story at any age carries connectives (the age-2 sample below has one in six
//   sentences ≈ 8 per book). Fewer than 4 across twelve pages is certainly a
//   list; 4+ passes and the chain's QUALITY stays with the human eye.
// REPEAT_MIN_PAGES = 2 to pass, 3 to pass silently: a declared refrain found on
//   one page is certainly not a refrain. Found on exactly 2 it exists but is
//   weak — that is doubt, so it passes WITH A NOTE instead of blocking.
// BUDGET_FLOOR = lo + (hi−lo)/4: rule 8 of law 3 already blocks any single page
//   below `lo`; this measures the MEAN. A book whose average page sits in the
//   bottom quarter of the band is certainly writing to the minimum that passes,
//   which is the owner's exact phrase for the disease.
const ENGINE_MIN_PAGES = 4;
const BINDER_MIN = 4;
const REPEAT_MIN_PAGES = 2;
const REPEAT_STANDARD_PAGES = 3;

// The closed binder list. Closed on purpose: an open-ended "does this feel
// causal" check is an impression, and impressions are banned from this gate.
// A word is a binder if it is one of these, or one of these behind the
// conjunctive ו, or any token that begins with the bound form כש/וכש (וכשאמא,
// כשהגשם). The bare relative ש is NOT detected — too many innocent words start
// with ש, and a matcher that guesses is the 9dc4a27 bug again, one layer up.
const BINDERS = new Set([
  "אבל", "כי", "אז", "ואז", "לכן", "ולכן", "פתאום", "ופתאום", "כדי", "בגלל",
  "אחרי", "לפני", "אם", "למרות", "בזכות", "עד", "אחר", // "אחר כך"
]);
function sentenceHasBinder(sentence) {
  for (const tok of tokenise(sentence)) {
    if (BINDERS.has(tok)) return true;
    if (tok.startsWith("ו") && BINDERS.has(tok.slice(1))) return true;
    if ((tok.startsWith("כש") || tok.startsWith("וכש")) && tok.length >= 4) return true;
  }
  return false;
}

// Quote verification: "the declared line appears on the declared page" must
// survive the writer quoting itself with slightly different punctuation —
// gershayim vs quotes, an em-dash dropped. Letters and digits are the claim;
// punctuation is typesetting. Both sides are normalised the same way and the
// match is space-padded so it is whole-word containment, not substring.
// The letter range is \u05D0-\u05EA (א-ת) ON PURPOSE, not the whole Hebrew
// block: \u0590-\u05FF also contains the gershayim ״, geresh ׳, maqaf ־ and
// nikud — punctuation that would stay glued to the word ("״פתחתי" ≠ "פתחתי")
// and defeat the very tolerance this normaliser exists to provide.
const norm = (s) => String(s || "")
  .toLowerCase()
  .replace(/[^\u05D0-\u05EAa-z0-9]+/g, " ")
  .trim();
const normContains = (haystack, needle) =>
  needle.length > 0 && ` ${norm(haystack)} `.includes(` ${norm(needle)} `);

// A declared engine word/phrase appears in a text when every one of its parts
// matches consecutive tokens under the same prefix-stack rule the variety draw
// uses. One shared matcher, imported — never a second opinion about Hebrew.
function textHasPhrase(text, phrase) {
  const parts = tokenise(phrase);
  if (!parts.length) return false;
  const toks = tokenise(text);
  for (let i = 0; i + parts.length <= toks.length; i++) {
    if (parts.every((p, j) => coreMatches(toks[i + j], p) || coreMatches(p, toks[i + j]))) return true;
  }
  return false;
}

// ── the writer-facing rules — the "yes" layer ───────────────────────────────
// Hebrew like law3Rules and for the same reason: these are the owner's
// standards in the owner's language, and the books are Hebrew.
export function craftRules(childAge, childName = "", bookLanguage = "he") {
  const a = Number(childAge) || 4;
  const [lo, hi] = wordRange(a);
  const { mean, max } = sentenceLimits(a);
  const young = a <= 5;
  const nm = String(childName || "").trim() || "[שם הילד/ה]";
  return `מלאכת הסיפור — שכבת ה"כן". חוק 3 אומר מה אסור; השכבה הזאת אומרת מה חייב להיות. סיפור שעומד בכל האיסורים ואין בו את אלה — נפסל:

א. שרשרת סיבתית. כל משפט נולד מהמשפט שלפניו: בגלל שקרה דבר — קורה הדבר הבא. אסור שהעמוד יהיה רשימת אירועים ("${nm} רץ. אמא פתחה. ${nm} קרא.") — בין המשפטים יש סיבה, תוצאה, הפתעה או תגובה, וזה נראה במילים: כי, אבל, אז, פתאום, כש..., כדי, בגלל, אחרי. לא בכל משפט — אבל ספר שלם כמעט בלי מילות קישור הוא רשימה, לא סיפור.

ב. הרעיון של ההורה הוא מנוע, לא צ'קליסט. שורת "Story direction" היא מה שההורה כתב על הילד/ה. אל תפזר את כל מה שכתוב בה כקישוטים — בחר מתוכה רכיב אחד ובנה ממנו את העלילה כולה: הרצון, המכשול והפתרון נולדים ממנו. שאר הרכיבים — תבלינים: אזכור קטן או כלום. דוגמה למה שאסור: ההורה כתב שהילד אוהב גיבורי־על, והסיפור הוא על כדור שהתגלגל, ופעמיים הילד צועק "אני גיבור־על!" — זה קישוט. כך כן: אהבת גיבורי־העל היא הסיפור עצמו — ${nm} מנסה להציל, להיות אמיץ כמו גיבור, והעלילה כולה עומדת על זה.

ג. רגע רגשי אחד אמיתי. בכל ספר יש עמוד אחד שבו הורה שמקריא בקול מרגיש משהו בגרון. לא תווית רגש (חוק 3 אוסר) — רגע שנבנה מגוף, ממגע, ממשפט קטן של דיבור, משקט. אחד בלבד, ובחר את העמוד שלו בכוונה.

ד. מוזיקה של הקראה. הספר נקרא בקול, והקול צריך מה לעשות:${young ? `
   - חזרה מכוונת היא קסם בגיל ${a}: בחר משפט חוזר אחד — גרעין מילים קבוע שחוזר לאורך הספר ומתפתח עם העלילה (אותן מילים בהתחלה, הסוף משתנה).` : ""}
   - גוון באורכי המשפטים: קצר אחרי ארוך, ארוך אחרי קצר. מותר לך משפט ממוצע עד ${mean} מילים ומשפט בודד עד ${max} — השתמש בזה: לפחות משפט אחד בספר מגיע באמת לאורך המותר.
   - תקציב המילים לעמוד הוא ${lo}–${hi}. כתוב אל אמצע התחום ומעלה — לא אל המינימום שעובר.

ה. הצהרת המלאכה — חובה. החזר בתוך ה-JSON אובייקט "craft" שמצהיר על הבחירות שלך. המנוע בודק כל הצהרה מול הטקסט עצמו — הצהרה שלא מתקיימת בעמודים פוסלת את הסיפור:
   - "engine": הרכיב האחד שבחרת, במילים שלקוחות מתוך דברי ההורה עצמם.
   - "engineWords": 3–6 מילים בשפת הסיפור שנושאות את המנוע בטקסט (למשל לרכיב "גיבורי על": גיבור, גלימה, להציל, אמיץ). מילים מהרשימה הזאת חייבות להופיע בפועל על לפחות ${ENGINE_MIN_PAGES} עמודים שונים — ורצוי הרבה יותר, כי המנוע מניע הכול.
   - "emotionalMomentPage": מספר העמוד (0–11) של הרגע הרגשי.
   - "emotionalMomentLine": המשפט המרכזי של הרגע, מצוטט מילה במילה מתוך טקסט אותו עמוד.
   - "repeatLine": ${young ? `גרעין המשפט החוזר — המילים שנשארות זהות בכל חזרה, שתי מילים לפחות. הגרעין חייב להופיע על לפחות ${REPEAT_STANDARD_PAGES} עמודים שונים.` : `"" (בגיל ${a} המשפט החוזר הוא רשות — אם בחרת בו, הצהר על הגרעין).`}`;
}

// ── the sample pages — one per age band, written in the new spirit ──────────
// These REPLACE the single age-4 sample (law3SampleBlock) in the writer prompt,
// per the owner's stage-1 order: "דף דוגמה לכל קשת גיל, כתוב ברוח החדשה."
// Each one was hand-checked against law 3 before being written down: word count
// inside the band, sentence mean/max inside sentenceLimits, past-tense
// narration, exclamations only inside dialogue, no emotion labels, everyday
// vocabulary. And each one demonstrates the craft layer: a causal chain with
// visible binders, sentence-length variety, and (for the young bands) a
// repeating line that evolves.
//
// Deliberately different plots from any test book and from each other (an
// umbrella, a shoelace, a diving board) so the model copies the manner, never
// the story — the same reasoning as the original Noa/puddle sample.
export const CRAFT_SAMPLES = {
  // Band ≤3 — 15–30 words, sentences mean ≤7 max ≤10. 28 words; lengths
  // 4,3,4,5,3,9. The refrain "טיף־טף על..." repeats and evolves; the chain is
  // hand out → rain on it → "קר!" → so the umbrella comes down.
  young:
    'אבא פתח את המטרייה. טיף־טף על המטרייה. יובל הוציא יד החוצה. טיף־טף על היד של יובל. ' +
    '"קר!" צחק יובל. אז אבא הוריד את המטרייה עד האף של יובל.',
  // Band 4–5 — 25–45 words, sentences mean ≤10 max ≤14. 35 words; lengths
  // 4,5,10,12,4. Chain: the knot opens → so she stops and ties it the way
  // grandma showed → the test kick → it holds → the whisper. The whisper is the
  // emotional moment, built from action and dialogue, never named.
  middle:
    'הקשר בשרוך נפתח שוב. דנה עצרה באמצע המדרכה והתכופפה. היא קשרה לאט, כמו שסבתא הראתה לה: אוזן, אוזן, ומתחת. ' +
    'אחר כך קמה ובעטה בכדור, הכי חזק שהיא יודעת — אבל הקשר נשאר סגור. "סבתא," לחשה דנה, "הצלחתי."',
  // Band 6+ — 40–70 words, sentences mean ≤14 max ≤20. 63 words; lengths
  // 7,7,14,5,14,10,6. Richer vocabulary, a remembered sentence doing the
  // chain's work, and the long sentences actually using the allowance.
  older:
    'עומר ספר את המדרגות אל המקפצה: שבע. מלמעלה הבריכה נראתה קטנה, כמו צלחת כחולה. ' +
    'הוא נזכר מה אמרה לו המאמנת אתמול: הגוף יודע, הראש רק צריך להסכים. עומר נשם פעם אחת, ארוכה. ' +
    'אחר כך הקצה של המקפצה נגמר, והמים באו אליו — קרים, מבעבעים, מלאים אור. ' +
    'כשהראש שלו יצא מהמים, הוא שמע את אבא. אבא קרא בשמו מהמדרגות, פעמיים.',
};

// Hebrew-only and silent otherwise, for exactly the reason law3SampleBlock is:
// the sample IS Hebrew prose demonstrating Hebrew rhythm; an invented English
// sample would be untested wording presented as an approved standard.
export function craftSampleBlock(childAge, bookLanguage = "he") {
  if (String(bookLanguage || "he") !== "he") return "";
  const a = Number(childAge) || 4;
  const sample = a <= 3 ? CRAFT_SAMPLES.young : a <= 5 ? CRAFT_SAMPLES.middle : CRAFT_SAMPLES.older;
  return `\nכך נראה עמוד שעומד גם בחוק 3 וגם במלאכת הסיפור, לגיל ${a}. חקה את האופן, לא את העלילה:\n"${sample}"\n`;
}

// The schema lines the writer prompt carries, kept HERE so the shape the gate
// reads and the shape the prompt requests are one string, not two copies.
export const CRAFT_SCHEMA_SNIPPET =
  `  "craft": {\n` +
  `    "engine": "string",\n` +
  `    "engineWords": ["string"],\n` +
  `    "emotionalMomentPage": 0,\n` +
  `    "emotionalMomentLine": "string",\n` +
  `    "repeatLine": "string"\n` +
  `  },\n`;

// Echo parsing, same posture as parseVarietyEcho: take only the declared
// fields, coerce the types, never trust anything else that rides along.
export function parseCraftEcho(data) {
  const c = data?.craft;
  if (!c || typeof c !== "object") return null;
  return {
    engine: String(c.engine || "").trim(),
    engineWords: Array.isArray(c.engineWords)
      ? c.engineWords.map((w) => String(w || "").trim()).filter((w) => w.length >= 2).slice(0, 8)
      : [],
    emotionalMomentPage: Number.isInteger(c.emotionalMomentPage) ? c.emotionalMomentPage : null,
    emotionalMomentLine: String(c.emotionalMomentLine || "").trim(),
    repeatLine: String(c.repeatLine || "").trim(),
  };
}

// ── the gate ─────────────────────────────────────────────────────────────────
// measureCraft(candidate, { childAge, childName, storyIdea })
//   candidate — the parsed story (pages[].text, craft echo).
// Returns { failures, notes, blocking, details }. `failures` block; `notes`
// are findings for the eye and NEVER block. Hebrew books only — the binder
// list, the prefix stack and the samples are all Hebrew; the caller gates on
// language exactly as it does for law 3.
export function measureCraft(candidate, { childAge, childName = "", storyIdea = "" } = {}) {
  const failures = [];
  const notes = [];
  const details = {};
  const a = Number(childAge) || 4;
  const pages = Array.isArray(candidate?.pages) ? candidate.pages : [];
  const texts = pages.map((p) => String(p?.text || ""));
  const c = candidate?.craft && typeof candidate.craft === "object"
    ? candidate.craft
    : parseCraftEcho(candidate || {});

  // ── 1. the declaration itself ─────────────────────────────────────────────
  // The director precedent: a count satisfied by something invisible is not
  // measuring. No declaration = nothing to verify = certain failure.
  if (!c) {
    failures.push('אובייקט "craft" חסר — המלאכה לא הוצהרה ולכן לא נמדדה');
  }

  // ── 2. the engine comes from the parent's idea ───────────────────────────
  const ideaToks = tokenise(storyIdea);
  details.engine = c?.engine || "";
  if (c) {
    if (!c.engine) {
      failures.push('לא הוצהר "engine" — רכיב מניע מתוך דברי ההורה');
    } else if (ideaToks.length >= 2) {
      const engineToks = tokenise(c.engine).filter((t) => t.length >= 2);
      const fromIdea = engineToks.some((et) =>
        ideaToks.some((it) => coreMatches(it, et) || coreMatches(et, it)));
      if (!fromIdea) {
        failures.push(`המנוע המוצהר ("${c.engine}") לא מופיע בדברי ההורה — המנוע חייב להילקח מהרעיון שלהם`);
      }
    } else {
      // A one-word or empty idea gives the matcher nothing to hold. Doubt —
      // to the eye, never to a block.
      notes.push("דברי ההורה קצרים מכדי לאמת שהמנוע נלקח מהם — הכרעה לעין");
    }
  }

  // ── 3. the engine drives the text ─────────────────────────────────────────
  if (c) {
    if (!c.engineWords?.length) {
      failures.push('לא הוצהרו "engineWords" — המילים שנושאות את המנוע בטקסט');
    } else {
      const enginePages = [];
      texts.forEach((t, i) => {
        if (c.engineWords.some((w) => textHasPhrase(t, w))) enginePages.push(i);
      });
      details.enginePages = enginePages;
      if (enginePages.length < ENGINE_MIN_PAGES) {
        failures.push(`המנוע מופיע על ${enginePages.length} עמודים בלבד (${enginePages.join(", ") || "אף אחד"}) — פחות מ-${ENGINE_MIN_PAGES}: המנוע בוודאות מקשט ולא מניע`);
      } else {
        notes.push(`המנוע מופיע על ${enginePages.length} עמודים — האם הוא באמת מניע את העלילה: הכרעה לעין`);
      }
    }
  }

  // ── 4. the emotional moment is where the writer says it is ───────────────
  if (c) {
    const p = c.emotionalMomentPage;
    if (p === null || p === undefined || !c.emotionalMomentLine) {
      failures.push("הרגע הרגשי לא הוצהר (עמוד + משפט מצוטט)");
    } else if (!Number.isInteger(p) || p < 0 || p >= texts.length) {
      failures.push(`עמוד הרגע הרגשי (${p}) מחוץ לתחום העמודים`);
    } else if (tokenise(c.emotionalMomentLine).length < 2) {
      failures.push("המשפט הרגשי המוצהר קצר ממילתיים — אין מה לאמת");
    } else if (!normContains(texts[p], c.emotionalMomentLine)) {
      failures.push(`המשפט הרגשי המוצהר ("${c.emotionalMomentLine}") לא נמצא בטקסט של עמוד ${p} — הצהרה שאינה בטקסט אינה נמדדת`);
    } else {
      notes.push(`הרגע הרגשי מוצהר בעמוד ${p} וקיים בטקסט — האם הוא באמת נוגע: הכרעה לעין`);
    }
    details.emotionalMomentPage = p;
  }

  // ── 5. the repeating line (young ages) ────────────────────────────────────
  // Required at ≤5, optional above. The declared core must not reduce to the
  // child's name alone — a "refrain" of the hero's name is rule 14 doing its
  // job, not music.
  if (c) {
    const young = a <= 5;
    const core = c.repeatLine || "";
    const nameToks = new Set(tokenise(childName));
    const coreToks = tokenise(core);
    const contentToks = coreToks.filter((t) => !nameToks.has(t));
    if (young && !core) {
      failures.push(`לגיל ${a} חובה משפט חוזר — "repeatLine" לא הוצהר`);
    } else if (core) {
      if (coreToks.length < 2 || contentToks.length < 1) {
        failures.push(`גרעין המשפט החוזר ("${core}") קצר או מורכב משם הילד/ה בלבד — זה לא פזמון`);
      } else {
        const repeatPages = [];
        texts.forEach((t, i) => { if (normContains(t, core)) repeatPages.push(i); });
        details.repeatPages = repeatPages;
        if (young && repeatPages.length < REPEAT_MIN_PAGES) {
          failures.push(`המשפט החוזר המוצהר ("${core}") נמצא על ${repeatPages.length} עמודים — פזמון שמופיע פעם אחת בוודאות אינו פזמון`);
        } else if (young && repeatPages.length < REPEAT_STANDARD_PAGES) {
          notes.push(`המשפט החוזר נמצא על ${repeatPages.length} עמודים — התקן ${REPEAT_STANDARD_PAGES}; חלש אך קיים, הכרעה לעין`);
        } else {
          notes.push(`המשפט החוזר נמצא על ${repeatPages.length} עמודים — האם הוא מתפתח: הכרעה לעין`);
        }
      }
    }
  }

  // ── 6. the word budget is used, not scraped ───────────────────────────────
  if (texts.length >= 6) {
    const [lo, hi] = wordRange(a);
    const totalWords = texts.reduce((n, t) => n + tokenise(t).length, 0);
    const meanWords = totalWords / texts.length;
    const floor = lo + (hi - lo) / 4;
    details.meanWords = Math.round(meanWords * 10) / 10;
    details.budgetFloor = floor;
    if (meanWords < floor) {
      failures.push(`ממוצע ${details.meanWords} מילים לעמוד — מתחת לרבע התחתון של התקציב (${floor} מתוך ${lo}–${hi}): כתיבה אל המינימום שעובר`);
    }
  }

  // ── 7. the music — sentence lengths actually vary ─────────────────────────
  const sentences = texts.flatMap((t) => splitSentences(t));
  const lens = sentences.map((s) => tokenise(s).length).filter((n) => n > 0);
  if (lens.length >= 10) {
    const { mean } = sentenceLimits(a);
    const maxLen = Math.max(...lens);
    const minLen = Math.min(...lens);
    details.sentenceLens = { min: minLen, max: maxLen, count: lens.length };
    if (maxLen < mean) {
      failures.push(`המשפט הארוך בספר הוא ${maxLen} מילים — אפילו הממוצע המותר (${mean}) לא נוצל פעם אחת: תקציב האורך בוודאות לא בשימוש`);
    }
    if (lens.length >= 20 && maxLen - minLen <= 2) {
      failures.push(`כל ${lens.length} המשפטים באורך ${minLen}–${maxLen} מילים — מונוטוניות ודאית, אין מוזיקה`);
    }
  }

  // ── 8. the chain — connectives exist at all ───────────────────────────────
  // Milan: 0 of 48. A chained story cannot avoid its own binders for twelve
  // straight pages; a book under BINDER_MIN is certainly an event list. The
  // chain's QUALITY — whether each sentence truly births the next — is a
  // judgement and stays with the eye.
  if (sentences.length >= 10) {
    const binderSentences = sentences.filter(sentenceHasBinder).length;
    details.binderSentences = binderSentences;
    details.sentenceCount = sentences.length;
    if (binderSentences < BINDER_MIN) {
      failures.push(`${binderSentences} משפטים עם מילת קישור מתוך ${sentences.length} — פחות מ-${BINDER_MIN}: רשימת אירועים, לא שרשרת סיבתית`);
    } else {
      notes.push(`${binderSentences} משפטים עם מילות קישור — האם השרשרת באמת סיבתית: הכרעה לעין`);
    }
  }

  return { failures, notes, details, blocking: failures.length === 0 };
}

// ── the rewrite feedback ─────────────────────────────────────────────────────
// Appended to the writer prompt for the ONE rewrite the owner allows. It names
// every failed count with its numbers, because "write it better" is an
// impression and the writer already proved it cannot guess what better means.
export function craftFeedback(m) {
  if (!m || m.blocking) return "";
  return `\n\n⚠️ הנסיון הקודם נפסל בשער מלאכת הסיפור. כתוב את הסיפור מחדש — סיפור חדש, לא תיקון נקודתי — ותקן את כל אלה:\n` +
    m.failures.map((f) => `- ${f}`).join("\n") +
    `\nוזכור: החזר אובייקט "craft" שההצהרות שבו מתקיימות בטקסט עצמו.`;
}

// Log/report formatting, same shape as formatMeasurement in law3.js.
export function formatCraftMeasurement(m, label = "craft") {
  const L = [`שער מלאכת הסיפור — ${label}:`];
  if (m.failures.length) {
    L.push(`  פסילות (${m.failures.length}):`);
    m.failures.forEach((f) => L.push(`    ✗ ${f}`));
  } else {
    L.push("  פסילות: אין");
  }
  m.notes.forEach((n) => L.push(`  לעין: ${n}`));
  L.push(`  פסילה אוטומטית: ${m.blocking ? "עובר" : "נפסל"}`);
  return L.join("\n");
}
