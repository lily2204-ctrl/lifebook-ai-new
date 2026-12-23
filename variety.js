// ── Skeleton variety — a DRAW, not a judgement ──────────────────────────────
// Owner ruling 2026-12-08, after the five-idea measurement (tools/plot-variety.mjs)
// found the engine writing one skeleton five times out of five:
//
//   opening in the kitchen                     5/5
//   obstacle "the loved object is stuck/lost"  5/5
//   mum + one helper met in the story          5/5
//   twist of the "substitute" kind             4/5
//   title "נועם ו..."                          4/5
//
// Her instruction was precise about the KIND of fix: "not a judgement rule but a
// draw in code". A rule that says "vary the opening" is a rule the model already
// believes it is obeying — the five books above were written under a prompt that
// asks for an original plot. A draw is different: the code picks, the model is
// told what was picked, and the picks cannot all be "kitchen" because the list
// says so and the memory says so.
//
// ── what the draw can and cannot do ─────────────────────────────────────────
// It enters the prompt as a REQUIREMENT, and afterwards measureVariety() reports
// what came back. It does not block. Two of the five fields can be checked
// mechanically (the opening place and the met character's name are strings that
// either appear in the scene plan or do not); the other three are categorical
// judgements, so they are checked by ECHO — the writer repeats back which
// obstacle/twist/title pattern it used, and the echo is compared to the draw.
// An echo proves the model read the draw; only the owner's eye proves the book
// is more varied. Both halves are printed in the report.
//
// ── the three decisions, as she ruled them ──────────────────────────────────
// 1. The memory of recent draws lives in the DATABASE, not in a local file —
//    "the engine will move to a server". It is stored on the book row itself
//    (inside generated_book, beside law3Record) so no migration is needed; see
//    recentVarietyDraws() in server.js for the one query that reads it back.
// 2. The customer's own request beats the draw ONLY for the field it actually
//    determines. If she wrote "he loves the sea", the opening place is hers and
//    the obstacle and twist are still drawn. The alternative — any request
//    cancels the whole draw — puts us back exactly where we started.
// 3. Requirement 16 (safety) beats the draw on collision, never the other way
//    round. "Bad weather" and "something looks scary" stay in the list, because
//    for a 5-year-old they are perfectly good obstacles; at 3 the safety rule
//    simply wins and the writer is told to drop the drawn obstacle and say so.
//
// Every list below is CLOSED and owner-approved (2026-12-08). Nothing here is
// invented by the code, and nothing is added at runtime.

// ── the lists ───────────────────────────────────────────────────────────────
// Each entry carries the Hebrew the owner reads and the English the writer gets.
// The prompt is English end to end, like every other structural field.

export const OPENING_PLACES = [
  { id: "kitchen",     he: "מטבח",                  en: "the kitchen" },
  { id: "yard",        he: "חצר הבית",              en: "the yard of the house" },
  { id: "garden",      he: "גינה ציבורית",          en: "a public garden" },
  { id: "playground",  he: "גן שעשועים",            en: "a playground" },
  { id: "bedroom",     he: "חדר השינה",             en: "the bedroom" },
  { id: "balcony",     he: "מרפסת",                 en: "the balcony" },
  { id: "stairwell",   he: "חדר מדרגות",            en: "the stairwell of the building" },
  { id: "cornershop",  he: "מכולת",                 en: "the corner shop" },
  { id: "beach",       he: "חוף",                   en: "the beach" },
  { id: "path",        he: "שביל ליד הבית",         en: "the path beside the house" },
  { id: "bathroom",    he: "חדר אמבטיה",            en: "the bathroom" },
  { id: "carseat",     he: "מושב אחורי במכונית",    en: "the back seat of the car" },
  // Added by the owner, 2026-12-08.
  { id: "farm",        he: "חווה",                  en: "a small farm" },
  { id: "library",     he: "ספרייה",                en: "a library" },
  { id: "forest",      he: "יער קטן",               en: "a small wood" },
  { id: "market",      he: "שוק",                   en: "a market" },
  { id: "grandparents",he: "הבית של סבא וסבתא",     en: "the grandparents' house" },
  { id: "station",     he: "תחנת רכבת",             en: "a train station" },
];

export const OBSTACLES = [
  { id: "stuck",      he: "משהו נתקע ולא זז",            en: "something is stuck and will not move" },
  { id: "lost",       he: "משהו אבד",                    en: "something is lost" },
  { id: "broken",     he: "משהו נשבר",                   en: "something is broken" },
  { id: "toohigh",    he: "משהו גבוה מדי",               en: "something is out of reach, too high up" },
  { id: "contested",  he: "מישהו אחר רוצה את אותו דבר",  en: "somebody else wants the very same thing" },
  { id: "timeup",     he: "הזמן נגמר (צריך לצאת/לישון)", en: "time runs out — they have to leave, or it is bedtime" },
  // careUnder5: at 3 this can collide with requirement 16. The collision is
  // resolved in the prompt, in favour of 16, and the writer reports the drop.
  { id: "weather",    he: "מזג אוויר מפריע",             en: "the weather gets in the way", careUnder5: true },
  { id: "scary",      he: "משהו נראה מפחיד",             en: "something looks frightening at first", careUnder5: true },
  { id: "dontknow",   he: "הגיבור לא יודע איך עושים את זה", en: "the hero does not know how it is done" },
  { id: "wet",        he: "משהו נרטב או התלכלך",         en: "something gets wet or dirty" },
];

export const TWISTS = [
  { id: "substitute", he: "תחליף",                          en: "a substitute takes the place of what was wanted" },
  { id: "helper",     he: "עזרה מדמות אחרת",                en: "another character's help changes what is possible" },
  { id: "obstacle",   he: "המכשול עצמו הופך לפתרון",        en: "the obstacle itself turns out to be the solution" },
  { id: "thirdtry",   he: "ניסיון שלישי מצליח",             en: "the third attempt is the one that works" },
  { id: "sharing",    he: "שיתוף — שני הצדדים מקבלים",      en: "sharing, so that both sides end up with something" },
  { id: "allalong",   he: "גילוי שהדבר היה שם כל הזמן",     en: "the thing was there the whole time and nobody looked" },
  { id: "letgo",      he: "ויתור ובחירה אחרת",              en: "the hero lets the first wish go and chooses another" },
  { id: "scale",      he: "שינוי קנה מידה (קטן/גדול יותר)", en: "a change of scale — much smaller, or much bigger, than expected" },
];

// ── title ANGLES, not patterns — owner ruling 2026-12-15 ─────────────────────
// The old list dealt the writer a fill-in FORMULA ("{שם} ו{חפץ}"), and a formula
// filled in is still a formula: the measured books read like one shelf. Her
// reversal: draw an ANGLE — a direction to write the title from — and let the
// writer craft a title that could only belong to this story. The two banal
// formulas ("{שם} ו{חפץ}", "{שם} ו{דמות}") were DELETED entirely, not softened;
// the other old formulas left with them, because the ruling names exactly these
// six angles as the closed set. Law 3's title rules (short, age-appropriate)
// still apply on top, and the child's name is used exactly as entered — the
// separate first-name wizard field is a later, approved step.
export const TITLE_ANGLES = [
  { id: "twist",        he: "תפנית — הכותרת רומזת לתפנית",  en: "the TWIST — the title hints at the story's turning point without giving it away" },
  { id: "question",     he: "שאלה",                          en: "a QUESTION — the title is a short question that the story answers" },
  { id: "moment-name",  he: "הרגע של {שם}",                  en: "the hero's MOMENT — the title names the single biggest moment of this story as {name}'s moment" },
  { id: "magic-moment", he: "רגע קסום בלי שם",               en: "a MAGICAL MOMENT — the title captures the story's most magical image, WITHOUT the child's name in it" },
  // The quote angle carries the owner's 2026-12-23 requirement in its own text:
  // the line must stand alone on a cover, for a reader who has not opened the
  // book. "I opened the elephant" is her named example of what is forbidden —
  // perfectly clear inside the story, gibberish on a cover. The standalone
  // judgement is guidance here; the measurable half (the quote really IS said
  // in the story) is gated in law3.js (measureQuoteTitle).
  { id: "quote",        he: "ציטוט מתוך הסיפור",             en: "a QUOTE — the title is a short line actually said aloud inside the story, word for word, AND it must make complete sense on its own to someone who has never read the story. A line that is only clear in context (\"I opened the elephant\") is forbidden — a cover has no context." },
  { id: "name-verb",    he: "{שם} + פועל",                   en: "NAME + VERB — the child's name and a verb of what the child does in this story" },
];

// The name of the character the hero MEETS during the story — the slot that in
// all five measured books was filled by "mum and one helper". Marked entries are
// the owner's 2026-12-08 instruction to widen the list towards the actual mix of
// names in Israel; they are a proposal inside an approved list, and any one of
// them can be struck without touching the code.
export const SIDE_NAMES = {
  f: [
    "מאיה", "שירה", "תמר", "יסמין", "עדן", "הודיה",
    "רוני", "נור", "אביגיל", "אלמה", "סהר", "ליאן",
    "מרים", "סלמא", "סופיה", "רבקה",          // ← proposed 2026-12-08
  ],
  m: [
    "גדי", "איתי", "עומר", "יונתן", "אדם", "נווה",
    "אורי", "רועי", "אמיר", "ליאם", "מתן", "סער",
    "קארים", "אליאס", "מארק", "שמואל",        // ← proposed 2026-12-08
  ],
};

// ── the customer's request wins its own field ───────────────────────────────
// Only the opening place and the met character are detectable with any honesty,
// and both are detected in the SAFE direction: a match makes the draw STAND
// DOWN for that field. The code never converts her words into a place of its
// own choosing — it only notices that she already chose, and keeps quiet.
const PLACE_WORDS = [
  "מטבח", "חצר", "גינה", "גן שעשועים", "חדר שינה", "מרפסת", "מדרגות", "מכולת",
  // "ספרי" was a stem meant to catch ספרייה/ספריה; under whole-word matching a
  // stem matches nothing, so the real forms stand here instead — and "ספרים"
  // (books, not a place) no longer trips it.
  "חוף", "ים", "שביל", "אמבטיה", "מכונית", "אוטו", "חווה", "יער",
  "ספרייה", "ספריה", "ספריית",
  "שוק", "סבא", "סבתא", "רכבת", "פארק", "בריכה", "גן הילדים", "גן ילדים",
  "beach", "kitchen", "garden", "farm", "library", "forest", "market", "station",
];
// A character the customer named herself. "בשם" catches "ילדה בשם מאיה"; the
// relation words catch "עם אחותו", "החבר שלו דני".
const CAST_WORDS = ["בשם", "אחות", "אחיו", "אח שלו", "אח שלה", "חבר", "חברה", "בן דוד", "בת דודה", "שכן", "שכנה"];

// ── whole words, not substrings — owner bug report 2026-12-15 ───────────────
// Book 89772dbd forfeited the opening-place draw with the reason "הלקוחה כבר
// קבעה מקום (ים)" on a request that never mentions the sea: the two letters sat
// inside "פילים" and "חיים". `includes()` cannot hold a Hebrew word list.
//
// What replaces it is token matching that still honours how Hebrew glues words:
//   · prefix stack — ו, ש/כש, ב/ל/מ/כ, ה in their legal order — so "בים",
//     "לים", "מהים" and "כשהגינה" still count as the customer naming a place;
//   · for the CAST words only, one possessive suffix — "אחותו", "חברה שלו" —
//     because the old substring behaviour caught those and losing them would
//     widen the draw where she already chose.
// The prefix stack is a real grammar, not "any letters from the set": under the
// loose version "כלבים" (dogs) parses as כ+ל+ב+ים and stands the draw down on a
// sea that is not there — the exact bug again, one layer deeper.
//
// Two residents look like prefix+word and are blocked by name: "מים" (water)
// and "שים" (put) both parse as a legal prefix + "ים". The stated price: a
// customer who writes the bare word "מים" as a place gets a drawn opening place
// anyway — the safe direction, a draw that runs, not a forfeit on a ghost.
const HEB_PREFIX_STACK = /^ו?(?:כש|ש)?[בלמכ]?ה?$/;
const PREFIX_LOOKALIKES = new Set(["מים", "שים", "לחבר", "מחבר"]);
const POSSESSIVE_SUFFIXES = ["ו", "ה", "י", "ך", "נו", "כם", "כן", "ם", "ן"];
// Exported 2026-12-20 for craft.js: the craft gate counts whether the declared
// engine words actually appear in the page texts, and Hebrew whole-word
// matching with the legal prefix stack is THIS rule — importing it is the only
// way the craft gate and the variety draw can never disagree about what
// "the word appears" means (the 9dc4a27 lesson, "ים" inside "פילים").
export const tokenise = (t) => String(t || "").toLowerCase().split(/[^a-z\u05d0-\u05ea]+/).filter(Boolean);
export function coreMatches(tok, word) {
  if (tok === word) return true;
  if (!tok.endsWith(word) || PREFIX_LOOKALIKES.has(tok)) return false;
  return HEB_PREFIX_STACK.test(tok.slice(0, tok.length - word.length));
}
function tokenMatches(tok, word, suffixes) {
  if (coreMatches(tok, word)) return true;
  if (!suffixes) return false;
  return POSSESSIVE_SUFFIXES.some((s) => tok.length > s.length && tok.endsWith(s) && coreMatches(tok.slice(0, -s.length), word));
}
const hit = (text, words, { suffixes = false } = {}) => {
  const toks = tokenise(text);
  return words.filter((w) => {
    const parts = String(w).toLowerCase().split(/\s+/);
    for (let i = 0; i + parts.length <= toks.length; i++) {
      if (parts.every((p, j) => tokenMatches(toks[i + j], p, suffixes))) return true;
    }
    return false;
  });
};

// ── the draw itself ─────────────────────────────────────────────────────────
// `recent` is the last few draws, newest first, exactly as recentVarietyDraws()
// returns them. `rand` is injected so the proof tool can run a deterministic
// sequence — a draw that cannot be replayed cannot be proved.
export function drawVariety({ storyIdea = "", recent = [], rand = Math.random } = {}) {
  const pick = (list, used, key) => {
    const taken = new Set(recent.map(r => r?.[key]).filter(Boolean));
    let pool = list.filter(x => !taken.has(typeof x === "string" ? x : x.id));
    // An exhausted pool must not silently freeze the draw on one value. It falls
    // back to the whole list and SAYS it fell back, which is the difference
    // between a memory that ran out and a memory that was never consulted.
    const exhausted = pool.length === 0;
    if (exhausted) pool = list;
    return { value: pool[Math.floor(rand() * pool.length)], exhausted };
  };

  const placeHits = hit(storyIdea, PLACE_WORDS);
  const castHits  = hit(storyIdea, CAST_WORDS, { suffixes: true });
  const standDown = {};

  let openingPlace = null;
  if (placeHits.length) {
    standDown.openingPlace = `הלקוחה כבר קבעה מקום בבקשתה ("${placeHits.join('", "')}")`;
  } else {
    openingPlace = pick(OPENING_PLACES, null, "openingPlace").value;
  }

  let metName = null, metGender = null;
  if (castHits.length) {
    standDown.metName = `הלקוחה כבר קבעה דמות בבקשתה ("${castHits.join('", "')}")`;
  } else {
    metGender = rand() < 0.5 ? "f" : "m";
    const taken = new Set(recent.map(r => r?.metName).filter(Boolean));
    let pool = SIDE_NAMES[metGender].filter(n => !taken.has(n));
    if (!pool.length) pool = SIDE_NAMES[metGender];
    metName = pool[Math.floor(rand() * pool.length)];
  }

  const obstacle = pick(OBSTACLES, null, "obstacle").value;
  const twist    = pick(TWISTS, null, "twist").value;

  // The title angle does NOT use pick(): its exhausted-pool fallback is the
  // whole list, and the owner's 2026-12-15 ruling makes the consecutive ban
  // HARD — never the same angle twice in a row, even when memory has eaten the
  // pool. So the fallback here still excludes the previous book's angle. Old
  // books stored the field as "titlePattern"; it is read as well, so a last
  // book from before the rename still counts for the ban (the one shared id,
  // "name-verb", would otherwise slip through twice in a row).
  const takenAngles = new Set(recent.map(r => r?.titleAngle || r?.titlePattern).filter(Boolean));
  const lastAngle = recent[0]?.titleAngle || recent[0]?.titlePattern || null;
  let anglePool = TITLE_ANGLES.filter(a => !takenAngles.has(a.id));
  if (!anglePool.length) anglePool = TITLE_ANGLES.filter(a => a.id !== lastAngle);
  const titleAngle = anglePool[Math.floor(rand() * anglePool.length)];

  return {
    openingPlace: openingPlace?.id || null,
    obstacle: obstacle.id,
    twist: twist.id,
    titleAngle: titleAngle.id,
    metName,
    metGender,
    standDown,
    drawnAt: new Date().toISOString(),
  };
}

const byId = (list, id) => list.find(x => x.id === id) || null;

// ── the prompt block ────────────────────────────────────────────────────────
// Only drawn fields are mentioned. A field that stood down is simply absent —
// the writer is never told "the customer chose this one", because then it would
// be explaining her request back to her instead of writing from it.
export function varietyRules(draw, { childAge } = {}) {
  if (!draw) return "";
  const place = byId(OPENING_PLACES, draw.openingPlace);
  const obst  = byId(OBSTACLES, draw.obstacle);
  const twist = byId(TWISTS, draw.twist);
  const angle = byId(TITLE_ANGLES, draw.titleAngle);
  const young = Number(childAge) < 5;

  const lines = [];
  if (place) lines.push(`- The story OPENS in ${place.en}. Page 0 happens there. This is a requirement, not a suggestion, and it is not the place the story has to stay in.`);
  if (obst)  lines.push(`- The real obstacle of the plot is of this kind: ${obst.en}. Write the obstacle the plot actually needs, of that kind.`);
  if (twist) lines.push(`- The twist is of this kind: ${twist.en}.`);
  if (angle) lines.push(`- The title is written from this ANGLE: ${angle.en}. The angle is a direction, not a template — do NOT fill in a formula. Craft a title that could only belong to THIS story. All the usual title rules still apply: short, in words a child of this age knows, and when the angle uses the child's name, use it exactly as given, letter for letter.`);
  if (draw.metName) lines.push(`- The character the hero MEETS during the story (the one marked "metInStory") is called ${draw.metName}, and is a ${draw.metGender === "f" ? "girl/woman" : "boy/man"}. Use exactly this name in the story text and in "nameInStory". Everything else about that character — age, role, what she does to the plot — is yours.`);
  if (!lines.length) return "";

  return `
RULE 5 — THE SKELETON YOU WERE DEALT
These were drawn for this book before you were called, so that five books in a row do not share one skeleton. They fix the SKELETON only; the story, the words, the characters and the pictures are entirely yours.
${lines.join("\n")}
- The CUSTOMER'S OWN REQUEST outranks any line above, but only the specific line it decides. If her request fixes the opening place, use hers and keep the drawn obstacle and twist exactly as dealt.
${young ? `- Requirement 16 (safety) outranks the drawn obstacle. At age ${childAge} an adult is near in every scene outside the house, and nothing may put the hero in real danger. If the obstacle above cannot be written that way, DROP it, write a different obstacle, and list it in "dropped" below.\n` : ""}- Echo back what you used, so it can be checked:
  "varietyDraw": { "openingPlace": "${draw.openingPlace || ""}", "obstacle": "${draw.obstacle}", "twist": "${draw.twist}", "titleAngle": "${draw.titleAngle}", "metName": "${draw.metName || ""}", "dropped": [ "the id of anything above you could not use" ] }
  Copy the ids exactly as written. If you dropped one, still copy its id and add it to "dropped" — never silently change an id to the thing you did instead.`;
}

// Normalises an echo object into fixed fields. Split out from parseVarietyEcho
// on purpose: there are two places an echo is read from, and conflating them
// once already produced a check that could not fail. See measureVariety.
function normEcho(e) {
  const o = e || {};
  const str = v => String(v ?? "").trim();
  return {
    openingPlace: str(o.openingPlace),
    obstacle: str(o.obstacle),
    twist: str(o.twist),
    titleAngle: str(o.titleAngle),
    metName: str(o.metName),
    dropped: (Array.isArray(o.dropped) ? o.dropped : []).map(str).filter(Boolean),
  };
}

// Reads the echo out of the WRITER'S RAW JSON, where it arrives as a top-level
// "varietyDraw" key. Called once, at store time.
export function parseVarietyEcho(data) {
  return normEcho(data?.varietyDraw);
}

// ── the measurement ─────────────────────────────────────────────────────────
// Report-only, deliberately. Three of the five fields are categorical and can
// only be checked by echo, and an echo is the model's own word; a gate on a
// model's own word blocks books on honesty, not on quality. The two fields that
// ARE mechanically checkable are still only reported, because a legitimate
// customer request, or requirement 16, can make either of them wrong on purpose.
export function measureVariety(story, draw) {
  if (!draw) return { ran: false, why: "לא הוגרל שלד לספר הזה", rows: [] };
  // The echo lives at story.varietyDraw.ECHO, not at story.varietyDraw. The
  // stored object is the DRAW with the echo in a sub-key, so reading
  // story.varietyDraw here would compare the draw against itself and every
  // field would pass for ever — a check that cannot fail is not a check.
  const echo = normEcho(story?.varietyDraw?.echo);
  const plan = story?.scenePlan || {};
  const places = Array.isArray(plan.places) ? plan.places : [];
  const cast   = Array.isArray(plan.cast) ? plan.cast : [];
  const firstPagePlaceId = String(story?.pages?.[0]?.place || "").trim();
  const firstPlace = places.find(p => p.id === firstPagePlaceId) || places[0] || null;

  const rows = [];
  const add = (field, he, want, got, verdict, how) => rows.push({ field, he, want, got, verdict, how });

  if (draw.openingPlace) {
    const want = byId(OPENING_PLACES, draw.openingPlace);
    const nameText = `${firstPlace?.name || ""} ${firstPlace?.look || ""}`.toLowerCase();
    // The English noun of the drawn place, minus the articles, has to show up in
    // what the writer called the place of page 0. Crude on purpose: it can be
    // fooled by a synonym, and that is reported as "לא ודאי", not as a failure.
    const noun = want.en.replace(/^(the|a|an)\s+/i, "").split(" ").pop().toLowerCase();
    const hitIt = nameText.includes(noun);
    add("openingPlace", "מקום הפתיחה", want.he, firstPlace?.name || "—",
      hitIt ? "ok" : (echo.openingPlace === draw.openingPlace ? "echo-only" : "miss"),
      'מדוד על scenePlan.places של עמוד 0');
  } else {
    add("openingPlace", "מקום הפתיחה", "—", firstPlace?.name || "—", "stood-down", draw.standDown?.openingPlace || "");
  }

  if (draw.metName) {
    const found = cast.find(c => String(c.nameInStory || "").trim() === draw.metName);
    add("metName", "שם הדמות הנפגשת", draw.metName,
      cast.map(c => c.nameInStory).filter(Boolean).join(", ") || "—",
      found ? "ok" : "miss", "מדוד על scenePlan.cast");
  } else {
    add("metName", "שם הדמות הנפגשת", "—", cast.map(c => c.nameInStory).filter(Boolean).join(", ") || "—",
      "stood-down", draw.standDown?.metName || "");
  }

  for (const [field, he, list] of [
    ["obstacle", "סוג המכשול", OBSTACLES],
    ["twist", "סוג התפנית", TWISTS],
    ["titleAngle", "זווית הכותרת", TITLE_ANGLES],
  ]) {
    const want = byId(list, draw[field]);
    const dropped = echo.dropped.includes(draw[field]);
    add(field, he, want?.he || draw[field], echo[field] || "—",
      dropped ? "dropped" : (echo[field] === draw[field] ? "echo-only" : "miss"),
      dropped ? "הכותב הודיע שהוא ויתר עליו" : "נבדק מול ההד שהכותב החזיר — לא מול הטקסט");
  }

  return { ran: true, rows, echo, echoPresent: Object.values(echo).some(v => v && v.length) };
}

// ── the side-story animal — a DRAW, not an invention. Owner order 2026-12-14 ─
// The director's rule 3 said "Invent ONE animal", and what is not drawn
// repeats: the invented kitten was named "פיפ" in two separate books, and the
// third book's animal was "כפתור". Same mechanism as the skeleton draw above —
// a closed owner-readable list, the code picks, the memory of recent books
// excludes, an exhausted pool falls back to the whole list AND says so.
//
// Only the TYPE and the NAME are drawn. The look, what it wants and how its
// little story ends stay the director's — those are the parts that must be tied
// to this book's own world, and a draw cannot know the book.
//
// Every type below passes director.js's own size rule (TOO_SMALL) by
// construction: nothing here is an insect, and everything is at least the size
// of the hero's two hands together.
export const SIDE_ANIMALS = [
  { id: "kitten",   he: "חתלתול",  en: "kitten" },
  { id: "puppy",    he: "כלבלב",   en: "puppy" },
  { id: "duckling", he: "ברווזון", en: "duckling" },
  { id: "rabbit",   he: "ארנבון",  en: "rabbit" },
  { id: "pigeon",   he: "יונה",    en: "pigeon" },
  { id: "chick",    he: "אפרוח",   en: "chick" },
  { id: "goatkid",  he: "גדי",     en: "goat kid" },
  { id: "lamb",     he: "טלה",     en: "lamb" },
  { id: "fawn",     he: "עופר",    en: "fawn" },
];

// Hebrew pet names, each with the transliteration the English prompt carries.
// Several are everyday Hebrew words (תות, כפתור, פלפל) — which is exactly why
// the draw excludes any name that appears in THIS book's own text: the
// director's gate rightly fails a side character whose name is written in the
// words, and a drawn name must not walk the book into that failure.
export const SIDE_ANIMAL_NAMES = [
  { he: "תות",    en: "Tut" },
  { he: "כפתור",  en: "Kaftor" },
  { he: "פצפון",  en: "Pitzpon" },
  { he: "גרגיר",  en: "Gargir" },
  { he: "צוף",    en: "Tzuf" },
  { he: "פלפל",   en: "Pilpel" },
  { he: "נמש",    en: "Nemesh" },
  { he: "בוטן",   en: "Boten" },
  { he: "סומסום", en: "Sumsum" },
  { he: "שובב",   en: "Shovav" },
  { he: "דובשן",  en: "Duvshan" },
  { he: "פתית",   en: "Ptit" },
];

// Drawn at the DIRECTOR stage, not with the skeleton, for one reason of order:
// the exclusions need the finished text (a name that appears in the story's own
// words is excluded on certainty), and the text does not exist when the
// skeleton is drawn. The result is merged into the stored varietyDraw so
// recentVarietyDraws() feeds it back as memory, exactly like metName.
export function drawSideAnimal({ story = {}, storyIdea = "", recent = [], rand = Math.random } = {}) {
  const notes = [];
  const text = [
    storyIdea, story?.title || "", story?.subtitle || "",
    ...(story?.pages || []).map(p => p?.text || ""),
  ].join(" ");

  // The type. Excluded on memory; then a type whose Hebrew word is already in
  // the book's text or the customer's request stands aside — a story that has
  // its own kitten must not get a second, silent kitten in the pictures.
  const takenTypes = new Set(recent.map(r => r?.sideAnimal).filter(Boolean));
  let types = SIDE_ANIMALS.filter(a => !takenTypes.has(a.id));
  if (!types.length) { types = SIDE_ANIMALS; notes.push("מאגר סוגי החיות מוצה מול הזיכרון — הוגרל מהרשימה המלאה"); }
  const freeTypes = types.filter(a => !text.includes(a.he));
  if (freeTypes.length) types = freeTypes;
  else notes.push("כל הסוגים הפנויים כבר מופיעים בטקסט של הספר — ההתנגשות לא נמנעה");
  const type = types[Math.floor(rand() * types.length)];

  // The name. Excluded on two certainties: used in a recent book, or appearing
  // (Hebrew or English) anywhere in this book's own text.
  const takenNames = new Set(recent.map(r => r?.sideAnimalNameHe).filter(Boolean));
  let names = SIDE_ANIMAL_NAMES.filter(n => !takenNames.has(n.he));
  if (!names.length) { names = SIDE_ANIMAL_NAMES; notes.push("מאגר השמות מוצה מול הזיכרון — הוגרל מהרשימה המלאה"); }
  const freeNames = names.filter(n => !text.includes(n.he) && !new RegExp(`\\b${n.en}\\b`, "i").test(text));
  if (freeNames.length) names = freeNames;
  else notes.push("כל השמות הפנויים מופיעים בטקסט של הספר — שער הבמאי עלול ליפול על כך, בקול");
  const name = names[Math.floor(rand() * names.length)];

  return {
    type: type.id, typeEn: type.en, typeHe: type.he,
    nameEn: name.en, nameHe: name.he,
    notes, drawnAt: new Date().toISOString(),
  };
}

// ── the KINDS of background life — owner order 2026-12-14 ───────────────────
// The director declares background life as a free sentence, and a free sentence
// cannot be counted. Measured on book fb75a10a: ten pages of background life,
// EIGHT of them the same thing — an adult doing errands. Every count passed.
// So each alive page now also declares its KIND from this closed list (English
// key = what the director writes back; Hebrew = the owner's plan), the director
// caps each kind inside the book, and the kinds a book used are stored in its
// varietyDraw so the next book's director is told not to lean on them again.
export const BACKGROUND_KINDS = {
  "children playing": "ילדים משחקים",
  "a family together": "משפחה יחד",
  "an adult at work or on an errand": "מבוגר במלאכה או בסידורים",
  "a dog or a cat": "כלב או חתול",
  "birds": "ציפורים",
  "farm or wild animals": "חיות משק או חיות בר",
  "someone riding or driving by": "מישהו רוכב או נוסע",
  "a vendor or a stall": "מוכר או דוכן",
  "a small creature nearby": "יצור קטן בקרבת מקום",
  "things moving in wind or water": "דברים נעים ברוח או במים",
};

// ── article-tolerant matching against the closed list ────────────────────────
// Book 392df674 (2026-12-15) failed the director gate TWICE on the kind
// "a adult at work or on an errand" — the list says "an adult…", the model
// wrote "a adult…", and the exact `in` check has no tolerance for a missed
// article. The model did not invent a kind; it missed one letter of grammar,
// and the book died for it.
//
// So the membership test gets the same treatment objects and spots already get
// in law4.js (ARTICLE_NOISE, the notebook lesson): articles, case, punctuation
// and spacing are noise; the WORDS are the identity. Articles are stripped
// everywhere in the phrase, not only at the front — the miss can be "on a
// errand" as easily as "a adult". After stripping, the ten keys are still ten
// distinct strings (verified by hand), so nothing collapses.
//
// Deliberately NOT semantic similarity: "a dragon in the sky" normalises to
// "dragon in sky", matches no key, and still fails the gate loudly. Only
// grammar-noise tolerance, nothing softer.
const KIND_ARTICLE = /\b(a|an|the)\b/g;
function normaliseKind(s) {
  return String(s || "").toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .replace(KIND_ARTICLE, " ")
    .replace(/\s+/g, " ").trim();
}
const KIND_BY_NORMAL = new Map(Object.keys(BACKGROUND_KINDS).map(k => [normaliseKind(k), k]));
// Returns the CANONICAL list key when the phrase matches one (exactly or up to
// grammar noise), or the original string untouched when it matches nothing —
// so the gate's failure report still shows the exact invented phrase.
export function canonicalBackgroundKind(s) {
  if (!s) return "";
  if (s in BACKGROUND_KINDS) return s;
  return KIND_BY_NORMAL.get(normaliseKind(s)) || s;
}

// The cross-book half. `recent` is newest first, exactly as recentVarietyDraws()
// returns it, so the most recent books' kinds enter the avoid list first. The
// list stops growing while at least `keepFree` kinds remain free — an avoid
// list that covers the whole closed list is an instruction that cannot be
// followed, which is the exhausted-pool rule of drawVariety in its soft form.
export function backgroundKindsToAvoid(recent = [], { keepFree = 4 } = {}) {
  const total = Object.keys(BACKGROUND_KINDS).length;
  const avoid = [];
  for (const r of recent) {
    for (const k of (Array.isArray(r?.backgroundKinds) ? r.backgroundKinds : [])) {
      if (!(k in BACKGROUND_KINDS) || avoid.includes(k)) continue;
      if (avoid.length >= total - keepFree) return avoid;
      avoid.push(k);
    }
  }
  return avoid;
}

export function formatVariety(m) {
  if (!m?.ran) return `הגרלת השלד: לא רצה — ${m?.why || "לא ידוע"}`;
  const mark = { ok: "✓", "echo-only": "~", miss: "✗", dropped: "⊘", "stood-down": "—" };
  const L = ["הגרלת השלד — דיווח בלבד, לא חוסם"];
  if (!m.echoPresent) L.push('  ⚠️ הכותב לא החזיר "varietyDraw" בכלל — אין הד לבדוק מולו');
  for (const r of m.rows) {
    L.push(`  ${mark[r.verdict] || "?"} ${r.he}: הוגרל "${r.want}" · התקבל "${r.got}"${r.how ? ` · ${r.how}` : ""}`);
  }
  L.push('  ✓ = נמדד בטקסט · ~ = רק הד של הכותב · ✗ = לא תאם · ⊘ = נזנח במוצהר · — = ההגרלה ירדה מראש');
  return L.join("\n");
}
