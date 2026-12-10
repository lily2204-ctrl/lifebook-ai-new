// law1.js — the law 1.3 filter: appearance words must never reach an image
// instruction ABOUT THE CHILD.
//
// LIFEBOOK_SPEC.md §1א: the child's appearance comes from the reference photo
// and from nothing else. Words compete with the photo and drift the face. This
// was measured in production, not theorised. Running this filter over the 60
// imagePrompts of the five surviving books catches 4 of them, e.g. book 05c74aed
// page 0 asking for "a cheerful toddler with curly dark hair" and page 3 for
// "his round face", while the photograph had already decided both.
//
// It lives in its own module rather than inside server.js for one reason: a test
// can IMPORT it. Importing server.js starts a listening server, so the earlier
// way to test this filter was to slice the lines out with sed and run the copy —
// and a copy is a different filter. tools/dump-appearance-filter.mjs imports
// this file, which is the same file server.js imports.
//
// Two things about this filter, on purpose:
//  1. It runs on the FIRST attempt. softenPrompt() only ever ran after a safety
//     refusal, so in the normal case nothing was filtered at all.
//  2. Where it cannot tell whose appearance it is looking at, it STRIPS. That is
//     the safe direction: a secondary character who loses her hair colour is a
//     consistency flaw, a child who keeps his is a broken supreme law.
//
// It cannot tell a pointer from a description — "same hair as the reference
// photo" is compliant and will still be stripped. That is also the safe
// direction: the edit call already has the photo, so the pointer is redundant.
// Each pattern swallows the WHOLE noun phrase, determiner and the introducing
// "with"/"having" included. Deleting only the adjective leaves an orphaned noun —
// "his curly hair catching the light" became "his catching the light" — and
// broken grammar is noise the image model still has to read.

// ── Owner ruling 2026-12-07: the filter is about the CHILD, not about everyone ─
//
// The filter used to be a flat sweep over the whole instruction with no notion of
// whose appearance it was deleting, so it deleted the mother's too. Measured in
// the test book, pages 8 and 10: the writer produced "the mother, a tall adult
// woman with short dark curls", the filter removed "curls", and the instruction
// that reached the illustrator read "a tall adult woman with short dark,".
//
// Both halves of that are defects, and they are different defects:
//   · SCOPE — a secondary character is ALLOWED and REQUIRED to have a fixed
//     described appearance. That is how the fox stayed the same fox for twelve
//     pages. Law 1.3 protects the child, because only the child has a photograph.
//   · TRUNCATION — a removal must never leave a half-finished description. A
//     model handed "a tall adult woman with short dark," has to invent something
//     to finish the phrase, which is precisely what the closed-scene rule exists
//     to prevent.
//
// Whose phrase is it? The story prompt forbids the writer to call the hero
// anything but "the young storybook hero/heroine", so the hero always carries an
// explicit anchor. A phrase is spared ONLY when a non-hero character is named
// closer to it than the hero is, inside the same sentence. Everything else —
// including an appearance phrase with no character named at all — is stripped.
//
// Note what is deliberately NOT in OTHER_ANCHOR: boy, girl, child, kid, baby,
// toddler. Those are the words the story prompt forbids for the hero, which
// makes them far more likely to BE the hero in disguise than to be a secondary
// character. Treating them as "someone else" would wave the child's own hair
// colour straight through, so they are treated as the hero and stripped. A
// secondary child character therefore loses its described appearance here — and
// gets it back from the cast look that law 4 splices in by code, which is a
// structural guarantee rather than a guess about grammar.
const HERO_ANCHOR = String.raw`(?:young\s+storybook\s+)?(?:hero|heroine)`;
const OTHER_ANCHOR = [
  // people
  'mother', 'mum', 'mom', 'mama', 'father', 'dad', 'daddy', 'papa',
  'grandmother', 'grandma', 'granny', 'grandfather', 'grandpa', 'grandad',
  'aunt', 'uncle', 'cousin', 'sister', 'brother', 'parent', 'parents',
  'friend', 'neighbour', 'neighbor', 'teacher', 'baker', 'shopkeeper',
  'librarian', 'farmer', 'postman', 'driver', 'woman', 'man', 'lady',
  'gentleman', 'adult', 'grown-up',
  // animals and stand-ins
  'fox', 'cub', 'dog', 'puppy', 'cat', 'kitten', 'bird', 'owl', 'duck',
  'duckling', 'rabbit', 'bunny', 'hedgehog', 'squirrel', 'horse', 'pony',
  'bear', 'turtle', 'frog', 'fish', 'mouse', 'goat', 'sheep', 'lamb', 'cow',
  'animal', 'creature', 'doll', 'teddy', 'scarecrow', 'snowman', 'puppet',
].join('|');

const HERO_RE  = new RegExp(String.raw`\b(?:the\s+)?${HERO_ANCHOR}\b`, 'gi');
const OTHER_RE = new RegExp(String.raw`\b(?:${OTHER_ANCHOR})s?\b`, 'gi');
// Without /g, for .test() — a global regex carries lastIndex between calls and
// would answer differently on identical input.
const HERO_TEST = new RegExp(String.raw`\b(?:the\s+)?${HERO_ANCHOR}\b`, 'i');

// A removal leaves a GAP mark behind (see GAP below), and the patterns have to
// read straight through one: after "blonde" is cut from "her long blonde
// braids", the hairstyle pattern must still see "her long … braids" as one
// phrase. Before this, it matched "braids" alone and left "her long" dangling.
const WS  = String.raw`[\s\u0001]`;
const SEP = String.raw`[\s,\u0001]`;

const DET = String.raw`(?:(?:with|having)${WS}+)?(?:his|her|their|its|the|a|an)?${WS}*`;
// "grey/gray/silver/white" added 2026-12-07. They were missing, which is the
// second half of the truncation: "a woman with grey curly hair" matched only
// "curly hair" and left "a woman with grey,".
const HAIR_ADJ  = "short|long|shoulder-length|chin-length|cropped|curly|wavy|straight|messy|tousled|neat|thick|fine|soft|shiny|dark|light|black|brown|blonde|blond|red|ginger|auburn|golden|chestnut|sandy|grey|gray|silver|white|wispy|fluffy|bushy";
// Eyes need a COLOUR word to match. Measured reason: "The cat looks excited,
// with big eyes and a playful posture" (book 1b0bf073 page 3) is scene detail
// about an animal, and a size-only rule deleted it for no identity gain. The
// cost of requiring colour is that a shape-only description of the child's eyes
// slips through; that is rarer, and the photo still outvotes it in the edit call.
const EYE_SIZE  = "big|bright|large|wide|round|sparkling|shining|gentle|soft|deep|almond-shaped";
const EYE_COLOR = "blue|brown|green|hazel|grey|gray|amber|dark|light";
const SKIN_ADJ  = "fair|pale|light|olive|tan|tanned|dark|deep|brown|ebony|warm|medium|golden";
const FEATURE   = "face|facial features|features|hair|skin|skin tone|eyes|eye colour|eye color|appearance|look|looks";

// Every adjective the patterns below can consume, in one alternation. Used only
// by the orphan sweeper, to eat an adjective run a removal left dangling.
const ADJ_ANY = `${HAIR_ADJ}|${EYE_SIZE}|${EYE_COLOR}|${SKIN_ADJ}`;
// The subset that can never be a noun. "light", "dark", "white" and "warm" can
// all end a legitimate phrase ("filled with warm light"); "curly" and
// "shoulder-length" cannot end anything. Used by findTruncation to tell damage
// from finished English.
const ADJ_ONLY = "short|long|shoulder-length|chin-length|cropped|curly|wavy|straight|messy|tousled|thick|shiny|blonde|blond|auburn|chestnut|sandy|wispy|bushy|almond-shaped|sparkling|olive|pale|fair|tanned";
// A run of hair adjectives, so a style word is never removed on its own. Without
// this prefix the hairstyle pattern matched "curls" inside "short dark curls".
const HAIR_RUN = String.raw`(?:(?:${HAIR_ADJ})${SEP}+(?:and${WS}+)?){0,4}`;
// The hairstyle words split in two, measured 2026-12-08 on a live book.
// Most of them can only ever be nouns, so they may be matched bare. Three of
// them are also everyday verbs, and the bare pattern ate one: the art
// director's sentence "Pip curls up against the teddy bear on the hero's knee"
// lost its verb and reached the illustrator as "Pip up against the teddy bear".
// A real hair description always carries a determiner ("her curls") or at least
// one hair adjective ("short dark curls"); a subject followed by a verb never
// does. So the verb-capable three require one of the two, and nothing else
// about the pattern changes.
const HAIR_STYLE_NOUN    = String.raw`ponytails?|pigtails|plaits|bangs|fringe|afro|dreadlocks|ringlets`;
const HAIR_STYLE_VERBISH = String.raw`curls|braids|braided`;
// DET with the determiner made compulsory. "with"/"having" alone is not enough —
// "having curls" is a hair description, but it is also the only way a bare
// participle reaches here, and requiring the article keeps one rule, not two.
const DET_REQ = String.raw`(?:(?:with|having)${WS}+)?(?:his|her|their|its|the|a|an)${WS}+`;

// Tails and heads that belong to an appearance phrase and must leave with it.
// Each one was a measured residue: "with freckles across the nose" left "across
// the nose", "blue eyes shining" left "shining", "a cheerful toddler" left "a
// cheerful". A dangling fragment is the same defect as a truncated phrase — the
// model has to invent a noun to finish it.
const MARK_TAIL = String.raw`(?:\s+(?:across|on|over|around|dotting|scattered\s+(?:across|over))\s+(?:his|her|their|the)\s+(?:nose|cheeks?|face|skin|forehead|bridge\s+of\s+(?:his|her|their|the)\s+nose)(?:\s+and\s+(?:cheeks?|nose|face))?)?`;
const EYE_TAIL  = String.raw`(?:\s*,?\s+(?:shining|sparkling|glinting|twinkling|gleaming|glowing))?`;
// A hairstyle usually comes with what the hair is doing — "her braids falling
// forward". The verb belongs to the hair, so it leaves with it; left behind it
// becomes a participle with no subject.
const HAIR_TAIL = String.raw`(?:\s+(?:falling|flowing|spilling|bouncing|swinging|tucked|peeking|poking|tied|pinned|held)\b[^,.;:]*)?`;
// Only fires when a determiner is present, so at most two words between "a" and
// the age noun are consumed. A bare "baby" with no determiner still matches on
// its own, as before.
const AGE_HEAD  = String.raw`(?:(?:a|an|the)\s+(?:[a-z]+\s+){0,2})?`;

const APPEARANCE_PATTERNS = [
  // hair
  [new RegExp(String.raw`\b${DET}(?:(?:${HAIR_ADJ})${SEP}+(?:and${WS}+)?){1,4}hair\b`, "gi"), "hair"],
  [new RegExp(String.raw`\b(?:curly|wavy|straight|dark|fair|light|red|black|brown|blonde|blond|golden)-haired\b`, "gi"), "hair"],
  [/\b(?:blonde|blond|brunette|redhead|ginger-haired)\b/gi, "hair colour"],
  [new RegExp(String.raw`\b${DET}${HAIR_RUN}(?:${HAIR_STYLE_NOUN})\b${HAIR_TAIL}`, "gi"), "hairstyle"],
  [new RegExp(String.raw`\b(?:${DET_REQ}${HAIR_RUN}|${DET}(?:(?:${HAIR_ADJ})${SEP}+(?:and${WS}+)?){1,4})(?:${HAIR_STYLE_VERBISH})\b${HAIR_TAIL}`, "gi"), "hairstyle"],
  // eyes
  [new RegExp(String.raw`\b${DET}(?:(?:${EYE_SIZE})\s+){0,2}(?:(?:${EYE_COLOR})${SEP}+(?:and${WS}+)?){1,2}eyes\b${EYE_TAIL}`, "gi"), "eye colour"],
  [/\b(?:blue|brown|green|hazel|grey|gray|dark|light)-eyed\b/gi, "eye colour"],
  // skin
  [new RegExp(String.raw`\b${DET}(?:${SKIN_ADJ})[- ]skinned\b`, "gi"), "skin tone"],
  [new RegExp(String.raw`\b${DET}(?:${SKIN_ADJ})\s+(?:skin|complexion)\b`, "gi"), "skin tone"],
  [new RegExp(String.raw`\b${DET}skin tone\b`, "gi"), "skin tone"],
  [new RegExp(String.raw`\b${DET}freckl\w*${MARK_TAIL}`, "gi"), "identifying mark"],
  [new RegExp(String.raw`\b${DET}dimple\w*${MARK_TAIL}`, "gi"), "identifying mark"],
  // apparent age and build — law 1 keeps both at whatever the photo shows
  [new RegExp(String.raw`\b${AGE_HEAD}(?:toddler|baby|infant|newborn|preschooler|teenager|teenage|teen|adolescent)\b`, "gi"), "apparent age"],
  [/\b(?:chubby|plump|skinny|slim|slender|petite|stocky)\b/gi, "build"],
  // face shape
  [new RegExp(String.raw`\b${DET}(?:round|oval|heart-shaped|chubby|soft|rounded)\s+face\b`, "gi"), "face shape"],
  // Claims of consistency. These are descriptions wearing a promise: "the same
  // face and hair as the previous page" tells the model to invent a face and
  // keep it, when the reference photo has already decided. The trailing
  // "as the previous page" / "in every scene" goes with it.
  [new RegExp(String.raw`\b(?:with\s+)?the\s+same\s+(?:${FEATURE})(?:(?:,|\s+and)\s+(?:${FEATURE}))*(?:\s+as\s+(?:in\s+)?(?:the\s+)?(?:previous|first|other|earlier|every|all)\s+\w+|\s+in\s+(?:every|all)\s+\w+|\s+as\s+before|\s+throughout)?`, "gi"), "appearance claim"],
  [new RegExp(String.raw`\b(?:with\s+)?same\s+(?:${FEATURE})(?:(?:,|\s+and)\s+(?:${FEATURE}))*(?:\s+as\s+(?:in\s+)?(?:the\s+)?(?:previous|first|other|earlier|every|all)\s+\w+|\s+in\s+(?:every|all)\s+\w+|\s+as\s+before|\s+throughout)?`, "gi"), "appearance claim"],
];

// An appearance phrase with NO character named before it in its sentence belongs
// to the hero as far as this filter is concerned, because the hero is the only
// figure guaranteed to be in every scene. Returns 'hero' or the matched
// non-hero word, so the report can say who kept the phrase and why.
const sentenceAround = (text, at) => {
  const starts = [".", "!", "?", ";"].map(c => text.lastIndexOf(c, at - 1));
  const ends = [".", "!", "?", ";"].map(c => text.indexOf(c, at)).filter(i => i >= 0);
  return text.slice(Math.max(-1, ...starts) + 1, ends.length ? Math.min(...ends) : text.length);
};

function ownerOfPhrase(text, at) {
  const bounds = [".", "!", "?", ";"].map(c => text.lastIndexOf(c, at - 1));
  const span = text.slice(Math.max(-1, ...bounds) + 1, at);
  let hero = -1, other = -1, otherWord = null;
  for (const m of span.matchAll(HERO_RE)) hero = m.index;
  for (const m of span.matchAll(OTHER_RE)) { other = m.index; otherWord = m[0]; }
  return other > hero ? otherWord : "hero";
}

// Protected spans: text this engine spliced in itself, which must never be
// filtered. A cast look written once and pasted by code is a fact about the
// book, not a guess by the writing model, and law 1.3 has no business in it.
// Marked with sentinels rather than inferred, so the guarantee is structural.
// Where a phrase was cut out. Carried only inside this function and removed
// before the text is returned; it exists so the cleanup can tell a comma that
// belonged to the deleted phrase from a comma that belongs to the sentence.
const GAP = "\u0001";

const KEEP_OPEN = "\u2063[[keep]]";
const KEEP_CLOSE = "[[/keep]]\u2063";
export const protectAppearance = (s) => `${KEEP_OPEN}${s}${KEEP_CLOSE}`;
const unprotect = (s) => s.replaceAll(KEEP_OPEN, "").replaceAll(KEEP_CLOSE, "");
const protectedRanges = (s) => {
  const out = [];
  let i = 0;
  for (;;) {
    const a = s.indexOf(KEEP_OPEN, i);
    if (a < 0) break;
    const b = s.indexOf(KEEP_CLOSE, a);
    if (b < 0) break;
    out.push([a, b + KEEP_CLOSE.length]);
    i = b + KEEP_CLOSE.length;
  }
  return out;
};

export function stripAppearanceWords(text = "") {
  let out = String(text);
  const removed = [];
  const spared = [];
  for (const [re, label] of APPEARANCE_PATTERNS) {
    out = out.replace(re, (m, ...rest) => {
      const at = rest[rest.length - 2];
      const whole = rest[rest.length - 1];
      if (protectedRanges(whole).some(([a, b]) => at >= a && at < b)) {
        spared.push(`${label}:"${m.trim()}" (מראה קבוע שהמנוע הדביק)`);
        return m;
      }
      const owner = ownerOfPhrase(whole, at);
      if (owner !== "hero") {
        spared.push(`${label}:"${m.trim()}" (שייך ל-"${owner}", לא לילד)`);
        return m;
      }
      // Sometimes the banned words ARE the only reference to the child. Book
      // 05c74aed page 0 opens "Wide establishing shot of a cheerful toddler
      // with curly dark hair…", so deleting the phrase deletes the child from
      // the instruction, and the illustrator is handed a scene with nobody in
      // it. The phrase is replaced by the anchor the story prompt requires —
      // which names the child without describing him, so law 1.3 still holds.
      removed.push(`${label}:"${m.trim()}"`);
      if (/^(?:a|an|the)\b/i.test(m.trim()) && !HERO_TEST.test(sentenceAround(whole, at))) {
        return "the young storybook hero";
      }
      return GAP;
    });
  }
  if (removed.length) {
    // Tidy what the deletions left behind. Each removal leaves a GAP mark, so
    // the cleanup knows WHERE the text was cut instead of guessing from grammar.
    // That matters for commas: "the hero, olive-skinned, stands by the gate"
    // loses the phrase between two commas, and the comma that OPENED the
    // appositive is now separating a subject from its verb. Both commas touching
    // a gap therefore go — which also fixes "hero, [gap] is looking around",
    // where only the opening comma exists.
    out = out
      .replace(/[^\S\n]+/g, " ")
      // A conjunct orphaned by a removal: "with curly dark hair and a bright
      // smile" keeps "and a bright smile" hanging off nothing. Only swallowed
      // when the conjunct is itself appearance — so "with blue eyes and a red
      // balloon" keeps the balloon, which the closed-scene rule needs.
      .replace(new RegExp(String.raw`${GAP}\s*and\s+(?:(?:a|an|the|his|her|their)\s+)?(?:[a-z-]+\s+){0,2}(?:${FEATURE}|smile|cheeks?|curls|braids|freckles|dimples)\b`, "gi"), GAP)
      // An adjective run or a bare conjunction left dangling against punctuation.
      // Order matters: the run goes first, because removing "short dark" from
      // "with short dark," is what turns it into "with,".
      .replace(new RegExp(String.raw`\b(?:with|having)\s+(?:(?:${ADJ_ANY})${SEP}+(?:and${WS}+)?)*(?:${ADJ_ANY})\s*(?=[,.;:]|$)`, "gi"), "")
      .replace(/\b(?:with|having|and)\s*(?=[,.;:]|$)/gi, "")
      // The gap, and any comma that was holding it in place.
      .replace(new RegExp(String.raw`\s*,?\s*${GAP}(?:[\s,]*${GAP})*\s*,?\s*`, "g"), " ")
      .replace(/\s+(?=[,.;:!?])/g, "")
      .replace(/,(\s*[,;])+/g, ",")
      .replace(/([,;:])\s*(?=[.])/g, "")
      .replace(/^[\s,;:]+/, "")
      .replace(/[\s,;:]+$/, "")
      .trim();
  }
  return { text: unprotect(out).replaceAll(GAP, " ").replace(/\s{2,}/g, " ").trim(), removed, spared };
}

// A removal that leaves a description half-finished is a defect in its own
// right, so it is detectable rather than left to be noticed in a printed book.
// Reports the dangling shapes: "with short dark," and a bare "with ," or "and .".
export function findTruncation(text = "") {
  const t = String(text);
  const shapes = [
    // The run must contain at least one word that can ONLY be an adjective.
    // Measured false positive without it: "a kitchen filled with warm light."
    // is finished English, and both "warm" and "light" are in the adjective
    // lists, so the shape fired on a sentence nothing had touched.
    new RegExp(String.raw`\b(?:with|having)\s+(?:(?:${ADJ_ANY})${SEP}+(?:and${WS}+)?)*(?:${ADJ_ONLY})${SEP}*(?:(?:${ADJ_ANY})${SEP}+(?:and${WS}+)?)*(?:${ADJ_ANY})?\s*(?=[,.;:]|$)`, "gi"),
    /\b(?:with|having|and)\s*(?=[,.;:]|$)/gi,
    /\b(?:with|having)\s+(?=[,.;:])/gi,
    /,\s*,/g,
    /,\s*and\s*(?=[,.;:]|$)/gi,
  ];
  const hits = [];
  for (const re of shapes) for (const m of t.matchAll(re)) hits.push(m[0].trim() || ",,");
  return hits;
}
