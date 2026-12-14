// law4.js — supreme-adjacent rule 4: the world has to move, and the plot has to
// be a plot. Owner work order 2026-12-07.
//
// The complaint it exists to answer, in the owner's words: "8 of 12 pages on the
// same hill with the same kite and the same fox, 4 pages in the same kitchen,
// one secondary character, and not one breathtaking illustration."
//
// ── The one design decision everything else follows from ────────────────────
//
// The places are DECLARED by the writer, not guessed from its prose.
//
// tools/dump-scene-variety.mjs measured the complaint with a word list, and
// said so in its own header: a word list cannot tell "the hill at the edge of
// the field" from a hill two miles away, and it knows only the nouns written
// into it. That is the fifth time in this project a checker has been caught
// reading adjacency as meaning. So law 4 does not ask a classifier where a page
// happens. It makes the writer name the place, give it an id, and point each
// page at one id — and then the counting is arithmetic on ids, which cannot be
// wrong about what it counted.
//
// The price is honest and worth stating: a declared field can lie. A writer can
// call two different scenes "kitchen" or one scene by two names. Arithmetic on
// ids cannot catch that. What catches it is the owner's eye, which is exactly
// why formatPlan() exists and why the plan is shown before a single illustration
// is paid for.
//
// ── What blocks and what does not ──────────────────────────────────────────
//
// Owner ruling: COUNTS BLOCK. JUDGEMENT DOES NOT. A count is a thing a machine
// cannot be wrong about — how many places, how many pages in a row, how many of
// the six situations, whether page 5 has the second character. Those fail the
// attempt and buy a rewrite. Whether the obstacle is a real obstacle, whether
// the twist surprises, whether the humour is funny — those are printed for the
// owner and never block, because a gate that blocks on a guess fails good books
// for a reason nobody can check.

// ── the standard ────────────────────────────────────────────────────────────
// From age 5 the standard is settled: 4 places, no more than 3 consecutive
// pages in one of them. For ages 2-4 the owner has NOT ruled yet — she asked to
// see two test books on one story idea, differing only in this, and decide by
// eye. Until she does, `variant` selects which one is in force and the default
// is the gentler of the two. The default is a placeholder, not a decision.
export function law4Standard(childAge, variant = "narrow") {
  const age = Number(childAge);
  if (Number.isFinite(age) && age >= 5) {
    return { minPlaces: 4, maxConsecutive: 3, label: "גיל 5+ — תקן מאושר", settled: true };
  }
  if (variant === "wide") {
    return { minPlaces: 4, maxConsecutive: 3, label: "גיל 2–4 — זרוע ב׳: 4 מקומות, עד 3 רצופים", settled: false };
  }
  return { minPlaces: 3, maxConsecutive: 4, label: "גיל 2–4 — זרוע א׳: 3 מקומות, עד 4 רצופים", settled: false };
}

// The six situations, as the writer must spell them in the JSON. English keys
// because every structural field the illustrator or the counter reads is
// English; the Hebrew beside each is for the owner's report only.
export const SITUATIONS = {
  "discovery":    "גילוי",
  "obstacle":     "מכשול",
  "help":         "עזרה",
  "climax":       "שיא",
  "coming home":  "חזרה הביתה",
  "quiet moment": "רגע שקט",
};
export const MIN_SITUATIONS = 4;

// ── the central deed of the page — owner ruling 2026-12-13, item 1 ──────────
//
// "In the story: the same central action on no more than three pages. If the
// parent's request is 'loves to draw', drawing may be the connecting thread,
// but every page needs a different moment (discovers, runs, shows, hides, is
// startled, laughs...)."
//
// Not the same axis as "situation" above, and that is the whole point.
// `situation` is the page's job in the PLOT — discovery, obstacle, climax. A
// page can be a discovery and a climax and a quiet moment and still show the
// hero bent over the same sheet of paper. In book 58ed6731 the six situations
// were spread properly across twelve pages and the hero was drawing on nearly
// all of them. The plot varied; the picture did not.
//
// This list lives HERE and not in director.js on purpose. The deed is a fact
// about the story's words, so the writer owns it, and the director reads it.
// The alternative — the director declaring the deed independently — produces a
// gate that cannot be satisfied: if the text has the hero drawing on ten pages,
// the director must either declare "drawing" ten times and fail forever, or
// declare something the text does not say and hand the illustrator a
// contradiction. One field, owned where the fact is.
//
// A connecting thread is allowed and is often right, which is why "drawing" is
// on the list at all. It is capped like everything else, so the thread can run
// through the book without becoming the book.
export const DEEDS = {
  "discovering": "מגלה",
  "running": "רץ",
  "showing": "מראה למישהו",
  "hiding": "מתחבא",
  "startled": "נבהל",
  "laughing": "צוחק",
  "making": "בונה או יוצר",
  "drawing": "מצייר",
  "waiting": "מחכה",
  "searching": "מחפש",
  "climbing": "מטפס",
  "carrying": "נושא",
  "giving": "נותן",
  "reaching": "מושיט יד אל משהו",
  "listening": "מקשיב",
  "calling out": "קורא בקול",
  "falling": "נופל או מועד",
  "helping": "עוזר",
  "choosing": "בוחר",
  "opening": "פותח",
  "arriving": "מגיע למקום",
  "leaving": "יוצא ממקום",
  "resting": "נח או נשכב",
  "watching": "מתבונן מרחוק",
};
export const MAX_SAME_DEED = 3;

// ── the exact point inside the place — owner ruling 2026-12-14, item 1 ───────
//
// Her words, on the contact sheet of book 0c297fe6: "pages 5, 6, 7 (and the
// cover too) — the same scene from different angles. Exactly what we did not
// want. The reason: 'place' is too general ('the courtyard'). We need another
// field — the exact point inside the place (by the table, on the bench, by the
// gate...)."
//
// She is right about the cause and it is worth stating precisely, because it is
// the same mistake law 4 was built to stop, one level down. `place` was made a
// declared field so the counting could be arithmetic — and the arithmetic was
// correct: the courtyard holds three pages, the cap is three, the gate passed.
// What the arithmetic could not see is that all three pages, and the cover with
// them, happen at the SAME TABLE in that courtyard. A place a child could walk
// to is a room; a picture is made at a spot in it.
//
// So the spot is declared by the WRITER, like the deed and for the same reason
// (see the DEEDS comment above): it is a fact about the story's own sentences.
// The writer put three consecutive beats at one table; no camera and no art
// director can move them, and asking the director to re-declare the spot would
// be comparing two guesses at one fact.
//
// ── TWO NUMBERS LIVE HERE AND ONLY ONE OF THEM IS HERS ──────────────────────
//
// MAX_SAME_SPOT_AND_POSE = 2 is her ruling, word for word: "same spot + same
// pose — at most two pages in the book. The cover counts." It is measured in
// director.js, because the pose is the director's field and only arrives there.
//
// MAX_SAME_SPOT = 2 is MINE, and it is a proposal, not a ruling. It exists
// because her rule, implemented exactly, would NOT have fired on the book she
// was looking at. Measured on 0c297fe6: pages 5, 6 and 7 are all at the
// courtyard table and their poses are sitting / reaching / leaning — three
// different bodies — and the cover re-uses page 7, so the biggest (spot + pose)
// group in that book is two. At the cap. Passing. The four pictures she objected
// to would have shipped again.
//
// The pose is what makes the pair toothless: it is the field with twelve values
// and it is chosen by the model that is being constrained, so it is the cheapest
// one to vary while changing nothing a reader sees. A cap on the SPOT ALONE is
// the smallest honest thing that catches what her eye caught. Two, because that
// is the number she already chose for the finer rule and because twelve pages
// across four places leaves room for it: three pages in a courtyard need two
// spots, not twelve.
//
// It blocks in measureLaw4 and not in the director, and that is worth more than
// tidiness — the cover is drawn EARLY, in parallel with the editing and before
// the director exists, so a spot failure caught here costs nothing, and the same
// failure caught in the director costs a cover that is already paid for.
export const MAX_SAME_SPOT = 2;
export const MAX_SAME_SPOT_AND_POSE = 2;

// ── normalising an open field ───────────────────────────────────────────────
// The spot is open text, like the director's mainObject, and an open field is
// how a cap gets walked around. The notebook taught this already: "the open
// notebook", "the closed notebook", "the notebook page" and "her notebook" are
// four strings, one object, and a cap of three never reached.
//
// So the word normalisation lives HERE, in the lower file, and director.js
// imports it rather than keeping a second copy — exactly like DEEDS. Two copies
// of a comparison that two different gates depend on is the drift that makes one
// of them stop measuring while still looking like a gate.
const ARTICLE_NOISE = /^(the|a|an|his|her|their|its|this|that|one|some)\s+/i;
export function normaliseObject(s) {
  let t = String(s || "").toLowerCase().replace(/[^a-z\s-]/g, " ").replace(/[\s-]+/g, " ").trim();
  while (ARTICLE_NOISE.test(t)) t = t.replace(ARTICLE_NOISE, "");
  return t.split(" ").filter(Boolean).map(w => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w)).join(" ");
}
// Same thing if either normalised phrase contains all the words of the other.
// Word-wise and not substring: "cat" must not match "catalogue".
function containsAll(a, b) {
  const A = String(a).split(" ").filter(Boolean);
  const B = String(b).split(" ").filter(Boolean);
  if (!A.length || !B.length) return false;
  const [short, long] = A.length <= B.length ? [A, B] : [B, A];
  return short.every(w => long.includes(w));
}
export function sameObject(a, b) { return containsAll(normaliseObject(a), normaliseObject(b)); }

// A spot gets one more step than an object does: the preposition comes off the
// front. "by the table", "at the table" and "on the table" name one point in the
// room, and a writer that answers the same question three ways would otherwise
// get three spots and a cap that is never reached.
//
// The price is stated rather than hidden, because it cuts the other way too:
// "under the table" and "on the table" also collapse into one spot, and there is
// a picture-book page where those are genuinely two different pictures. That
// error blocks a legal book and buys a free rewrite; the opposite error ships
// four pictures of one table and costs her eye and $0.70. The stricter direction
// is the cheap one, so the stricter direction is the one taken.
const SPOT_PREPOSITION = /^(in front of|next to|close to|out of|by|at|on|in|near|beside|behind|under|underneath|beneath|inside|outside|against|around|over|atop|across|through|along|from)\s+/i;
export function normaliseSpot(s) {
  let t = String(s || "").toLowerCase().replace(/[^a-z\s-]/g, " ").replace(/[\s-]+/g, " ").trim();
  while (SPOT_PREPOSITION.test(t)) t = t.replace(SPOT_PREPOSITION, "");
  return normaliseObject(t);
}
export function sameSpot(a, b) { return containsAll(normaliseSpot(a), normaliseSpot(b)); }

// The count is of COUNTED characters, which is not the same as the number of
// entries in the cast. Owner ruling 2026-12-07, after reading the first two test
// plans: "in both books the two secondary characters are the teddy and mum. The
// teddy is the child's own object from the request, so in practice only mum was
// added. That is exactly my original complaint: there are no new participants."
//
// So a companion — a toy, an object or a pet the customer named in her own
// request — is carried in the cast (it needs a fixed look like anything else the
// illustrator draws) but is NOT counted towards this minimum. The teddy is the
// fox: it was never the variety, it was the thing the variety was missing from.
export const CAST_MIN = 2;
export const CAST_MAX = 3;
// And at least one of the counted characters must be somebody the hero MEETS
// during the story — a friend, a child at the park, a neighbour, a grandmother,
// an animal met on the way. A household adult who was there from page 0 does not
// satisfy this on its own.
export const MIN_MET_IN_STORY = 1;
// Human page numbers, not indices: "the second character enters by page 5".
export const SECOND_CAST_BY_PAGE = 5;

const WOW_FRAMING = "wide establishing shot";

// ── the cover, and the page it was taken from — owner item 3, 2026-12-13 ────
// "The same moment is allowed, but in a COVER composition — a different angle
// and distance from the page, the figures facing the reader, room for the
// title. And the page of that same moment gets a clearly different angle."
//
// Why the cover's composition is declared HERE, by the writer, and not by the
// art director: the cover is drawn EARLY, in parallel with the text editing and
// before the director stage exists (server.js, "the cover starts HERE"). The
// director cannot compose a picture that is already being drawn. So the writer
// declares the cover's camera, and the director is handed it and forbidden to
// repeat it on the page the moment came from.
//
// Two of ours caused the duplicate in 58ed6731 — the cover and page 8 were the
// same drawing — and both are fixed on this side:
//   · the writer was told to write coverMoment "exactly like an imagePrompt —
//     action, place, props, other characters, CAMERA FRAMING". So it handed back
//     the page, framing included. The camera is now a separate declared field
//     and the writer is told to keep it out of the prose.
//   · nothing asked for a cover COMPOSITION at all. Now three things are asked
//     for, and the first of them is counted.
//
// The angles are a SUBSET of the director's sixteen, not a new list, because the
// director's gate compares the page's angle against this string — two lists that
// drift apart make that comparison vacuous while still looking like a gate. The
// subset is asserted key-by-key AND label-by-label in
// tools/debug/law4-cover-gate.mjs, so renaming an angle in director.js breaks a
// test instead of silently unhooking the cover check. The list is duplicated
// rather than imported on purpose: director.js already imports DEEDS from this
// file, and a cycle between the two core files is a worse price than a proved
// duplication.
//
// Nine of the sixteen are left out, and the reason is the same for all of them:
// a cover is picked up off a shelf by the face on the front. An angle that puts
// the hero behind a second figure, small in a large world, sharp behind a
// foreground detail, or turned away cannot do that — and the reflection angle is
// excluded twice over, because the cover prompt forbids the hero appearing more
// than once in the frame.
export const COVER_ANGLES = {
  "from high above, looking down at the hero":
    "מלמעלה, מביט מטה על הילד",
  "from down at ground level, the camera resting on the floor":
    "מגובה הרצפה",
  "from below, looking up at the hero":
    "מלמטה כלפי מעלה",
  "from one side, the hero in three-quarter profile":
    "מהצד, שלושת־רבעי פרופיל",
  "on a tilted diagonal":
    "באלכסון",
  "from up among the branches or the high corner of the room, looking down at an angle":
    "מלמעלה באלכסון — מהענפים או מפינת החדר",
  "from the far end of a path, a corridor or a row, the hero coming toward the camera":
    "מקצה השביל או המסדרון, הילד מתקדם אל המצלמה",
};

// ── the prompt block ────────────────────────────────────────────────────────
// Appended to the wizard writer prompt. Templates are excluded by owner ruling:
// a template has its own bible, its own cast and its own places, and law 4 would
// fight it.
export function law4Rules({ childAge, standard, singlePlaceRequested = false }) {
  const s = standard || law4Standard(childAge);

  // The customer's request beats the standard. Deliberately NOT inferred from
  // the story idea — see shouldWarnAboutSinglePlace() below for why.
  if (singlePlaceRequested) {
    return `
RULE 4 — THE WORLD (the customer asked for ONE place, so the variety-of-place standard is OFF)
- Keep the story in the single place the customer asked for. Do not invent a journey to satisfy a quota.
- Everything else in rule 4 still applies in full: the cast, the situations, the one wow page, and variety INSIDE that one place — a different corner, different objects, something that changed since the last page. Twelve pages in one room must still be twelve different pictures.
${castAndPlotRules()}
${jsonRules({ minPlaces: 1, maxConsecutive: 12, singlePlace: true })}`;
  }

  return `
RULE 4 — THE WORLD MOVES, AND THE PLOT IS A PLOT
- The story visits at least ${s.minPlaces} DIFFERENT places, and never spends more than ${s.maxConsecutive} pages in a row in the same one. A place is somewhere a child could walk to and know she had arrived: a kitchen, a riverbank, a market street, a loft, a bus. The same room from another angle is NOT a second place.
- It is ONE plot line travelling between those places — the hero goes somewhere, something happens, she goes on. Not several unrelated episodes stitched together, and not a tour.
- Inside a place, every page must still be its own picture: a different corner, different objects, or something that has changed since the page before. Two pages that could be the same photograph taken twice are a failure even if they are two legal pages of the same place.
- Change the light, the weather or the time of day ONLY where the story itself causes it — evening falling, a storm arriving, going indoors. Never as a decoration, and never instead of a new place or a new deed. A dusk version of the same hill is still the same hill.
- At least ONE page is a wow page: a wide establishing shot that opens onto something large or surprising — a view the child has not seen before, a world much bigger than the hero. One page, not three; it must be the page where the story earns it.
${castAndPlotRules()}
${jsonRules(s)}`;
}

function castAndPlotRules() {
  return `- ${CAST_MIN} or ${CAST_MAX} COUNTED secondary characters — BESIDES the hero, who is never one of them and is never listed in the cast. The hero is in every scene by definition; the cast list is only for the others. The SECOND of them appears no later than page ${SECOND_CAST_BY_PAGE}. Vary them: do not write two children the same age, or two grandmothers. An animal, a grown-up, an older child, a much younger child — different ages, different sizes, different kinds.
- A toy, an object or a pet that the CUSTOMER NAMED IN HER REQUEST is a COMPANION, not one of those counted characters. Put it in the cast with "companion": true so the illustrator draws it the same way every time — and then it does not count towards the ${CAST_MIN}. It was already the child's, so bringing it along adds nobody. The counted characters are on top of it.
- At least ${MIN_MET_IN_STORY} of the counted characters is somebody the hero MEETS DURING THE STORY — a friend, a child at the playground, a neighbour, a shopkeeper, a grandmother she goes to visit, an animal met on the way. Mark it "metInStory": true. A grown-up who was already at home on page 0 is a legitimate counted character but does NOT satisfy this: somebody new has to enter the hero's world inside the book.
- Every counted character has a JOB IN THE PLOT: she helps, she gets in the way, or she changes something. A character who is only there to be sweet does not belong in the book. The one the hero meets especially — if the plot would be identical without her, she is decoration.
- Use at least ${MIN_SITUATIONS} of these six kinds of page, and label each page with the one it is: ${Object.keys(SITUATIONS).join(", ")}.
- EVERY PAGE HAS A DIFFERENT CENTRAL DEED — what the hero is DOING in that page's own sentences. Label each page with one of these: ${Object.keys(DEEDS).join(", ")}. No deed may be the central deed of more than ${MAX_SAME_DEED} of the twelve pages. If the customer's request is a thing the child loves to do — drawing, baking, football — that may be the thread running through the book, and it still may not be the deed on more than ${MAX_SAME_DEED} pages. On the others the hero does something ELSE about it: she discovers, she runs, she shows somebody, she hides it, she is startled, she laughs, she gives it away. A book where the hero does the same thing on nine pages is nine copies of one picture, whatever the plot says is happening and however the camera moves.
- The deed must be a thing a reader could SEE in the picture. It is the verb of the page, not the mood of the page.
- EVERY PAGE ALSO NAMES THE EXACT POINT INSIDE ITS PLACE — "spot". A place is a room or a yard; a picture is made at a spot in it. "the kitchen" is the place, and "the table", "the window sill", "the open fridge", "the step by the back door" are spots in it. No more than ${MAX_SAME_SPOT} of the thirteen pictures may be made at the same spot, AND THE COVER IS ONE OF THE THIRTEEN: it re-uses the moment of one page, so it stands at that page's spot too. Three pages at one table plus a cover of the same table is four pictures of one table, whatever the camera does and however the plot moves — that is the exact book this rule exists to stop. If the story wants to stay in one place for three pages, move the hero inside it: she starts at the table, she goes to the window, she ends up on the floor by the door.
- A spot is a thing in the place, not a direction onto it. "the table" is a spot; "from the other side of the table", "a close view of the table" and "above the table" are cameras, and the camera is not yours to choose.
- The plot needs a GOAL the hero wants, a REAL OBSTACLE that genuinely stands in the way (not a worry, not a feeling — something that is actually in the road), at least one TWIST where things turn out other than expected, and an ENDING that closes what the opening opened.
- One page has a moment of humour and one page has a moment of warmth — both shown through what somebody DOES, never through a word naming a feeling. The age-language rule above is not relaxed for them.
- Every character who appears in a page's text must be named in that page's "characters" list. The illustrator is given each character's fixed look automatically from the cast list, so describe each one ONCE, in the cast, and never re-describe them page by page.`;
}

function jsonRules(s) {
  return `- Add a "scenePlan" object to your JSON, and the fields below to every page. All of it in ENGLISH, including names, exactly like the other fields the illustrator reads:
  "scenePlan": {
    "places": [ { "id": "short-slug", "name": "the kitchen", "look": "what the illustrator must draw there, one sentence" } ],
    "cast":   [ { "id": "short-slug", "nameInStory": "exactly as the name is written in the story text, in the story's own language", "look": "the fixed appearance the illustrator draws every single time, one sentence, never the hero's face", "role": "what this character does to the plot", "companion": true ONLY for a toy/object/pet the customer named in her request, "metInStory": true for a character the hero meets during the story } ],
    NOTE on "cast": secondary characters ONLY. Never an entry for the hero — not under "hero", not under the hero's own name, not even to say the photograph is the reference. The hero's appearance comes from the photograph and from nowhere else, and an entry here would put words about the hero into the illustration instruction, which is forbidden. Same for a page's "characters" list: it names the OTHERS present on that page, never the hero.
    "plot":   { "goal": "", "obstacle": "", "twist": "", "ending": "" }
  }
  and on every page:
    "place": "the id of one declared place",
    "spot": "the exact point inside that place where this picture is made — a thing in the room, two or three words, no camera: 'the table', 'the window sill', 'the gate', 'the bottom step'. No more than ${MAX_SAME_SPOT} pictures at one spot, and the cover counts as a picture at the spot of the page it re-uses",
    "sceneChange": "what is different here from the previous page in this same place — a corner, an object, something that changed",
    "situation": "one of: ${Object.keys(SITUATIONS).join(" | ")}",
    "deed": "one of: ${Object.keys(DEEDS).join(" | ")}" — the central thing the hero DOES on this page, no more than ${MAX_SAME_DEED} pages sharing one,
    "characters": [ "cast ids of the SECONDARY characters present on this page — never the hero" ],
    "wow": true on the single wow page and false everywhere else,
    "humour": true on the one humour page, "warmth": true on the one warmth page.
- EXACTLY ${CAST_MIN} or ${CAST_MAX} entries in "cast" that are NOT marked "companion": true. Count them before you respond. Do not count the hero — the hero is not in the list at all — and do not count a companion. A companion entry is extra and sits outside that number. At least ${MIN_MET_IN_STORY} of the counted ones carries "metInStory": true.
- ${s.singlePlace ? "There is one place, so every page points at it." : `At least ${s.minPlaces} entries in "places", and no more than ${s.maxConsecutive} consecutive pages may share a "place".`}`;
}

// ── parsing ─────────────────────────────────────────────────────────────────
// Tolerant on shape, strict on nothing: a missing field becomes an empty one and
// the measurement below reports it. Parsing must not throw — a story that fails
// law 4 is still a story, and the attempt loop decides what to do with it.
export function parseScenePlan(data) {
  const plan = data?.scenePlan || {};
  const str = (v) => String(v ?? "").trim();
  return {
    places: (Array.isArray(plan.places) ? plan.places : []).map((p, i) => ({
      id: str(p?.id) || `place${i}`,
      name: str(p?.name),
      look: str(p?.look),
    })),
    cast: (Array.isArray(plan.cast) ? plan.cast : []).map((c, i) => ({
      id: str(c?.id) || `cast${i}`,
      nameInStory: str(c?.nameInStory),
      look: str(c?.look),
      role: str(c?.role),
      // Absent means false, deliberately: a writer that omits the flag gets its
      // entry COUNTED, which fails loudly on the minimum, rather than silently
      // excused from it. The safe default is the strict one.
      companion: c?.companion === true,
      metInStory: c?.metInStory === true,
    })),
    plot: {
      goal:     str(plan.plot?.goal),
      obstacle: str(plan.plot?.obstacle),
      twist:    str(plan.plot?.twist),
      ending:   str(plan.plot?.ending),
    },
  };
}

export function parsePagePlan(p) {
  const str = (v) => String(v ?? "").trim();
  return {
    place:       str(p?.place),
    // Lower-cased but NOT normalised here. The raw words are what the owner
    // reads on the plan and on the contact sheet, and "the window sill" is worth
    // more to her eye than "window sill". The folding happens inside the
    // comparison (sameSpot), where it belongs: a parser that stored the
    // normalised form would make the report unreadable to buy nothing.
    spot:        str(p?.spot).toLowerCase(),
    sceneChange: str(p?.sceneChange),
    situation:   str(p?.situation).toLowerCase(),
    // Lower-cased for the same reason as `situation`: it is matched against a
    // closed list, and "Drawing" and "drawing" must not count as two deeds.
    deed:        str(p?.deed).toLowerCase(),
    characters:  (Array.isArray(p?.characters) ? p.characters : []).map(c => String(c ?? "").trim()).filter(Boolean),
    wow:     p?.wow === true,
    humour:  p?.humour === true,
    warmth:  p?.warmth === true,
  };
}

// ── the thirteen pictures, grouped by the point they are made at ────────────
// One grouping routine, used by two gates: the spot cap here in law 4, and the
// spot + pose cap in director.js. The director's needs the pose, which does not
// exist until the director has answered, so it passes `poses` and gets the same
// grouping one level finer. Two hand-written groupers would drift, and a gate
// built on a drifted copy stops measuring while still looking like a gate.
//
// THIRTEEN, not twelve. The cover is a picture of this book and the owner said
// so explicitly — "the cover counts". It re-uses the moment of one page, so it
// stands where that page stands. A cover excluded from the count is how three
// pages at a table and a cover of the same table add up to a legal three.
//
// Grouping is by (place, spot) and not by spot alone, because a spot is a point
// INSIDE a place: "the table" in the kitchen and "the table" in the art room are
// two tables. Matching them would block a book for a coincidence of vocabulary.
export function spotGroups(story, { poses = null } = {}) {
  const pages = story?.pages || [];
  const groups = [];
  const add = (index, isCover) => {
    const p = pages[index];
    const spot = String(p?.spot || "").trim().toLowerCase();
    if (!spot) return;
    const place = String(p?.place || "");
    const pose = poses ? String(poses[index] || "") : "";
    let g = groups.find(x => x.place === place && x.pose === pose && sameSpot(x.spot, spot));
    if (!g) { g = { place, spot, pose, spellings: new Set(), pages: [], cover: false }; groups.push(g); }
    g.spellings.add(spot);
    if (isCover) g.cover = true; else g.pages.push(index);
  };
  pages.forEach((_, i) => add(i, false));
  const from = story?.coverFromPage;
  if (Number.isInteger(from) && from >= 0 && from < pages.length) add(from, true);
  for (const g of groups) g.size = g.pages.length + (g.cover ? 1 : 0);
  return groups;
}

// How a too-large group is reported, written once so the two gates say the same
// sentence in the same shape. "תמונות" and not "עמודים" on purpose: the cover is
// one of them and it is not a page.
// The singular is spelled out rather than left as "1 תמונות", because the full
// spread is printed on books that PASS — where most groups are of one — and a
// report the owner reads should not be written in broken Hebrew.
export function formatSpotGroup(g) {
  const where = [...g.pages.map(i => `עמ' ${i}`), g.cover ? "הכריכה" : ""].filter(Boolean).join(", ");
  const count = g.size === 1 ? "תמונה אחת" : `${g.size} תמונות`;
  return `"${[...g.spellings].join(" / ")}" ב-"${g.place}" — ${count} (${where})`;
}

// The cover's two declared fields. Separate from parseScenePlan because they sit
// at the top level of the story next to coverMoment, not inside the scene plan.
//
// coverFromPage is read strictly rather than through Number(), because Number("")
// and Number(null) are both 0 — a legal page index. A missing declaration would
// have become "the cover is page 0", silently and wrongly, on every book that
// omitted the field. Only a real number or a run of digits is accepted; anything
// else is null, and null is what the measurement reports.
export function parseCoverPlan(data) {
  const raw = data?.coverFromPage;
  const n = typeof raw === "number" ? raw
    : /^\d+$/.test(String(raw ?? "").trim()) ? Number(String(raw).trim())
    : NaN;
  return {
    coverFromPage: Number.isInteger(n) ? n : null,
    // Lower-cased for the same reason as the deed: it is matched against a closed
    // list, and it is also compared against the director's angle for the page —
    // "On A Tilted Diagonal" must not read as a second angle.
    coverAngle: String(data?.coverAngle ?? "").trim().toLowerCase(),
  };
}

// The cover's composition, as the sentence that actually reaches the illustrator.
// Same pattern as castLookSentence below: the declaration and the sentence that
// carries it live together, so a field cannot be declared, counted, printed on
// the plan and then never make it into the picture. server.js splices this into
// the cover prompt; tools/debug/law4-cover-gate.mjs asserts what it contains.
//
// Empty when no legal angle was declared, deliberately: the alternative is
// inventing a camera the writer did not choose, and then the director's "page N
// may not reuse the cover's angle" check is comparing against a guess.
export function coverCompositionSentence(story) {
  const ang = String(story?.coverAngle || "").trim().toLowerCase();
  if (!(ang in COVER_ANGLES)) return "";
  // "everyone facing the reader" is worded exactly as the director's reserved
  // cover staging, which is forbidden on every page of the book. The two must
  // say the same thing in the same words — asserted in the test.
  return `The camera is ${ang}. This is the cover, so everyone facing the reader: the hero, and anyone else in the frame, look out of the picture at the child holding the book. Keep the upper third of the frame calm and uncluttered, with no head and nothing important in it, so a title can be set over it afterwards.`;
}

// ── the cast look, spliced in by code ───────────────────────────────────────
// The fox stayed the same fox across twelve pages only because the engine put
// the same sentence into every prompt. Asking the writer to "keep them
// consistent" is the instruction that was already in the prompt when the
// complaint was written.
//
// Wrapped in law 1's protection sentinels: these ARE appearance words, they are
// deliberate, they belong to a secondary character and not to the child, and
// the law 1.3 filter must not touch them. Protection is structural rather than
// grammatical for exactly the reason law1.js records — the filter was caught
// deleting the mother's hair because it could not tell whose hair it was.
// The hero is NOT a member of the cast, and that is enforced in code rather
// than trusted to the prompt. Measured on the first law-4 test book
// (2026-12-07, book 411e67a3): the writer put an entry with id "hero" at the
// head of the cast on all three attempts, and it did two separate kinds of
// damage.
//  1. It inflated the count — three secondary characters were reported as four,
//     and the gate blocked a book that actually obeyed the rule.
//  2. Far worse: a cast entry's `look` is the one text this engine splices into
//     the prompt PROTECTED, where the law 1.3 filter is structurally forbidden
//     to touch it. A hero entry there is a hole straight through law 1.3 — an
//     appearance sentence for the child that nothing can strip. In this book
//     the look happened to be a photo pointer ("Use the supplied visual
//     reference without adding any written appearance details"), which is
//     harmless; one sentence of hair colour instead and the child drifts, with
//     the filter watching and permitted to do nothing.
// So: blocked in measureLaw4, and dropped here as well, because the splice must
// be safe even in a book that shipped with failures.
//
// Deliberately NOT in the certain set: "boy", "girl". A secondary character can
// legitimately be an older boy, and a gate blocks only on certainty.
const HERO_IDS = /^(?:hero|the-hero|child|the-child|protagonist|main-character)$/i;
export function isHeroEntry(entry = {}, childName = "") {
  const id = String(entry?.id || "").trim().replace(/[\s_]+/g, "-");
  const name = String(entry?.nameInStory || "").trim();
  const child = String(childName || "").trim();
  if (HERO_IDS.test(id)) return true;
  if (child && (name === child || id.toLowerCase() === child.toLowerCase())) return true;
  return false;
}

// Companion and met-in-story are DECLARED by the writer, never inferred from the
// customer's words. The alternative was a noun list over the story idea —
// "דובי", "teddy", "dog" — and that is the same mistake this file has now
// recorded seven times: a word list cannot tell the child's own toy from a toy
// she finds in a shop window on page 6, and it knows only the nouns somebody
// thought to type into it. A declaration can lie; arithmetic on it cannot be
// wrong about what it counted, and the lie is what the owner's eye on the plan
// is for.
export function isCompanion(entry = {}) { return entry?.companion === true; }
export function isMetInStory(entry = {}) { return entry?.metInStory === true; }

export function castLookSentence(story, pageIndex, protect = (s) => s, childName = "") {
  const cast = (story?.scenePlan?.cast || []).filter(c => !isHeroEntry(c, childName));
  const page = story?.pages?.[pageIndex];
  const ids = page?.characters || [];
  const present = ids.map(id => cast.find(c => c.id === id)).filter(c => c && c.look);
  if (!present.length) return "";
  const looks = present.map(c => c.look.replace(/\s*[.;]\s*$/, "")).join("; ");
  // "Never the hero's face" is law 1.4, restated at the point of use rather than
  // trusted to be remembered from the style block.
  return protect(`The secondary characters in this scene look exactly as follows, identical on every page they appear: ${looks}. None of them has the hero's face.`);
}

// ── the measurement ─────────────────────────────────────────────────────────
// failures  — counts. These block an attempt.
// judgement — for the owner's eye. These never block.
export function measureLaw4(story, { childAge, childName = "", standard, singlePlaceRequested = false } = {}) {
  const s = standard || law4Standard(childAge);
  const pages = story?.pages || [];
  const plan = story?.scenePlan || { places: [], cast: [], plot: {} };
  const failures = [];
  const judgement = [];

  const placeIds = new Set(plan.places.map(p => p.id));
  const castIds = new Set(plan.cast.map(c => c.id));
  const used = pages.map(p => p.place || "");

  // 1. declarations that do not resolve. Checked first: every count below reads
  // these fields, so a dangling id would make the rest of the numbers fiction.
  const badPlace = pages.map((p, i) => [i, p.place]).filter(([, id]) => !id || !placeIds.has(id));
  if (badPlace.length) {
    failures.push(`עמודים עם מקום שלא הוכרז: ${badPlace.map(([i, id]) => `עמ' ${i}${id ? ` ("${id}")` : " (ריק)"}`).join(", ")}`);
  }
  const badCast = [];
  pages.forEach((p, i) => (p.characters || []).forEach(id => { if (!castIds.has(id)) badCast.push(`עמ' ${i} → "${id}"`); }));
  if (badCast.length) failures.push(`דמויות בעמוד שאינן ברשימת הדמויות: ${badCast.join(", ")}`);

  // 2. places and runs — the complaint itself, in arithmetic.
  const distinct = new Set(used.filter(id => placeIds.has(id)));
  if (!singlePlaceRequested && distinct.size < s.minPlaces) {
    failures.push(`מקומות שונים: ${distinct.size} (נדרש ${s.minPlaces})`);
  }
  let run = 1, worstRun = pages.length ? 1 : 0, worstAt = 0;
  for (let i = 1; i < used.length; i++) {
    if (used[i] && used[i] === used[i - 1]) run++; else run = 1;
    if (run > worstRun) { worstRun = run; worstAt = i - run + 1; }
  }
  if (!singlePlaceRequested && worstRun > s.maxConsecutive) {
    failures.push(`רצף באותו מקום: ${worstRun} עמודים רצופים מעמ' ${worstAt} (מקסימום ${s.maxConsecutive})`);
  }

  // 3. variety inside a place. Two pages of one place that declare the same
  // change — or no change — are the "same photograph twice" case.
  const byPlace = new Map();
  pages.forEach((p, i) => {
    if (!p.place) return;
    if (!byPlace.has(p.place)) byPlace.set(p.place, []);
    byPlace.get(p.place).push([i, String(p.sceneChange || "").trim().toLowerCase()]);
  });
  for (const [id, entries] of byPlace) {
    if (entries.length < 2) continue;
    const empty = entries.filter(([, c]) => !c).map(([i]) => i);
    if (empty.length) failures.push(`מקום "${id}": עמודים ללא תיאור מה השתנה — ${empty.map(i => `עמ' ${i}`).join(", ")}`);
    const seen = new Map();
    for (const [i, c] of entries) {
      if (!c) continue;
      if (seen.has(c)) failures.push(`מקום "${id}": עמ' ${i} ועמ' ${seen.get(c)} מצהירים על אותו שינוי ("${c}")`);
      else seen.set(c, i);
    }
  }

  // 4. the cast. The hero is reported as its own failure rather than folded
  // into the count, so the log says which of the two things went wrong.
  const heroEntries = plan.cast.filter(c => isHeroEntry(c, childName));
  const secondary   = plan.cast.filter(c => !isHeroEntry(c, childName));
  if (heroEntries.length) {
    failures.push(`הגיבור הוכרז ברשימת הדמויות: ${heroEntries.map(c => `"${c.id}"`).join(", ")} — הרשימה היא לדמויות משנה בלבד, והמראה שבה מודבק לפרומפט מוגן מפני מסנן חוק 1.3`);
  }
  // A companion stays in `secondary` for everything the illustrator needs — a
  // fixed look, appearing on pages, being spliced into prompts — and comes out
  // of `counted`, which is the only set the minimum is measured on.
  const companions = secondary.filter(isCompanion);
  const counted    = secondary.filter(c => !isCompanion(c));
  if (counted.length < CAST_MIN || counted.length > CAST_MAX) {
    failures.push(`דמויות משנה נספרות: ${counted.length} (נדרש ${CAST_MIN}–${CAST_MAX})${
      companions.length ? ` — ${companions.length} מלווה/ים (${companions.map(c => c.nameInStory || c.id).join(", ")}) אינם נספרים` : ""}`);
  }
  const met = counted.filter(isMetInStory);
  if (met.length < MIN_MET_IN_STORY) {
    failures.push(`דמויות שהילד פוגש בתוך הסיפור: ${met.length} (נדרש ${MIN_MET_IN_STORY}) — מלווה שהיה שלו מההתחלה ומבוגר מהבית אינם נחשבים`);
  }
  // First appearance of every non-hero entry, companion included — "declared and
  // never drawn" is a defect for a companion exactly as much as for anybody else.
  const firstPageAny = new Map();
  pages.forEach((p, i) => (p.characters || []).forEach(id => {
    if (!firstPageAny.has(id)) firstPageAny.set(id, i);
  }));
  // The by-page-5 rule, though, is measured on the COUNTED set only. Measured
  // reason: the companion is on page 0 in both test books, so including it would
  // make "the second character" mean the first real one — and a friend arriving
  // on page 11 would pass a rule written to force her in early.
  const countedIds = new Set(counted.map(c => c.id));
  const firstPageOf = new Map([...firstPageAny].filter(([id]) => countedIds.has(id)));
  const entries = [...firstPageOf.entries()].sort((a, b) => a[1] - b[1]);
  if (entries.length >= 2) {
    const secondHumanPage = entries[1][1] + 1;
    if (secondHumanPage > SECOND_CAST_BY_PAGE) {
      failures.push(`הדמות השנייה נכנסת בעמ' ${secondHumanPage} (נדרש עד עמ' ${SECOND_CAST_BY_PAGE})`);
    }
  }
  const never = secondary.filter(c => !firstPageAny.has(c.id)).map(c => c.id);
  if (never.length) failures.push(`דמויות שהוכרזו ולא מופיעות באף עמוד: ${never.join(", ")}`);
  const noLook = secondary.filter(c => !c.look).map(c => c.id);
  if (noLook.length) failures.push(`דמויות ללא מראה קבוע: ${noLook.join(", ")} — בלעדיו הקוד לא יכול להדביק להן מראה זהה בכל עמוד`);

  // 5. a character written into the page's words but not declared on the page.
  // This is the one check that reads prose, and it reads it in the only way that
  // is safe: an exact search for a name the writer itself declared. It does not
  // parse, infer, or guess who is present.
  const unnamed = [];
  pages.forEach((p, i) => {
    const text = String(p.text || "");
    for (const c of secondary) {
      if (!c.nameInStory) continue;
      if (!text.includes(c.nameInStory)) continue;
      if (!(p.characters || []).includes(c.id)) unnamed.push(`עמ' ${i}: "${c.nameInStory}" בטקסט ולא ברשימת העמוד`);
    }
  });
  if (unnamed.length) failures.push(`דמות בטקסט שלא הוכרזה בעמוד (ולכן לא תאויר): ${unnamed.join(", ")}`);

  // 6. situations.
  const situations = pages.map(p => String(p.situation || "").toLowerCase());
  const badSituation = situations.map((v, i) => [i, v]).filter(([, v]) => !v || !(v in SITUATIONS));
  if (badSituation.length) {
    failures.push(`עמודים עם סיטואציה לא מוכרת: ${badSituation.map(([i, v]) => `עמ' ${i}${v ? ` ("${v}")` : " (ריק)"}`).join(", ")}`);
  }
  const distinctSituations = new Set(situations.filter(v => v in SITUATIONS));
  if (distinctSituations.size < MIN_SITUATIONS) {
    failures.push(`סוגי סיטואציה שונים: ${distinctSituations.size} (נדרש ${MIN_SITUATIONS} מתוך 6)`);
  }

  // 6b. the central deed. This is the count that answers the owner's item 1 —
  // the complaint that the hero was drawing on nearly every page of 58ed6731
  // while the plot, the places and the camera all varied correctly.
  //
  // A cap and not a distinctness rule, on purpose: the connecting thread is
  // allowed. Three pages of drawing in a book about a child who loves to draw is
  // the thread; eight is the book.
  const deeds = pages.map(p => String(p.deed || "").toLowerCase());
  const badDeed = deeds.map((v, i) => [i, v]).filter(([, v]) => !v || !(v in DEEDS));
  if (badDeed.length) {
    failures.push(`עמודים עם פעולה מרכזית לא מוכרת: ${badDeed.map(([i, v]) => `עמ' ${i}${v ? ` ("${v}")` : " (ריק)"}`).join(", ")}`);
  }
  const deedPages = new Map();
  deeds.forEach((v, i) => {
    if (!(v in DEEDS)) return;
    if (!deedPages.has(v)) deedPages.set(v, []);
    deedPages.get(v).push(i);
  });
  for (const [deed, on] of deedPages) {
    if (on.length > MAX_SAME_DEED) {
      failures.push(`הפעולה "${DEEDS[deed]}" (${deed}) היא הפעולה המרכזית ב-${on.length} עמודים — ${on.map(i => `עמ' ${i}`).join(", ")} (מקסימום ${MAX_SAME_DEED})`);
    }
  }

  // 6b-II. the exact point inside the place — owner item 1, 2026-12-14.
  //
  // The cap she could not get from `place`: the courtyard legally held three
  // pages of 0c297fe6 and all three were at the same table, with the cover
  // making a fourth picture of it. Counted over THIRTEEN pictures, because the
  // cover is one and she said so.
  //
  // The number is a proposal and not her ruling — see MAX_SAME_SPOT above for
  // what is hers and what is mine, and why her own rule would not have fired
  // here. One constant to move if two is wrong.
  const noSpot = pages.map((p, i) => [i, String(p.spot || "").trim()]).filter(([, v]) => !v).map(([i]) => i);
  if (noSpot.length) {
    failures.push(`עמודים בלי נקודה מדויקת בתוך המקום: ${noSpot.map(i => `עמ' ${i}`).join(", ")}`);
  }
  const groupsBySpot = spotGroups(story);
  const overSpot = groupsBySpot.filter(g => g.size > MAX_SAME_SPOT);
  if (overSpot.length) {
    failures.push(`אותה נקודה ביותר מ-${MAX_SAME_SPOT} תמונות (הכריכה נספרת): ${overSpot.map(formatSpotGroup).join("; ")}`);
  }

  // 6c. the cover's own declarations — owner item 3. Three counts, and they are
  // all three "was it declared, and is it in the list": whether the cover is
  // BEAUTIFUL is the owner's eye on the sheet, and whether the page reads as a
  // different picture of the same moment is counted later, in the director.
  //
  // It blocks here rather than in the director for one reason that is a fact
  // about the order things happen in: the cover is drawn right after this gate
  // passes, and the director runs after that. A cover with no declared camera
  // caught in the director is a cover that was already paid for.
  //
  // On a RESUME run of a book written before 2026-12-13 these three will report
  // as missing, because they were. Deliberately not special-cased: the only two
  // call sites a resume reaches are report-only, no cover is redrawn there, and
  // the line is true. A "skip the cover checks if the book looks old" branch
  // would be a shim that silences a real statement about a real book.
  if (!String(story?.coverMoment || "").trim()) {
    failures.push(`לא הוכרז רגע כריכה (coverMoment)`);
  }
  const coverFrom = story?.coverFromPage;
  if (!Number.isInteger(coverFrom) || coverFrom < 0 || coverFrom >= pages.length) {
    failures.push(`הכריכה לא הצביעה על עמוד: coverFromPage=${coverFrom === null || coverFrom === undefined ? "חסר" : coverFrom} (נדרש מספר שלם 0–${Math.max(pages.length - 1, 0)})`);
  }
  const coverAngle = String(story?.coverAngle || "").trim().toLowerCase();
  if (!(coverAngle in COVER_ANGLES)) {
    failures.push(`זווית הכריכה אינה מהרשימה הסגורה: ${coverAngle ? `"${coverAngle}"` : "חסרה"} (${Object.keys(COVER_ANGLES).length} זוויות מותרות לכריכה)`);
  }

  // 7. the wow page. Both halves are counts: the flag, and the framing the flag
  // claims. "Breathtaking" is not measurable and is not measured — what is
  // measured is that exactly one page was nominated and that it is a wide shot.
  const wow = pages.map((p, i) => [i, p]).filter(([, p]) => p.wow === true);
  if (!wow.length) failures.push(`אין עמוד וואו מסומן`);
  if (wow.length > 1) failures.push(`${wow.length} עמודי וואו מסומנים (נדרש אחד: ${wow.map(([i]) => `עמ' ${i}`).join(", ")})`);
  for (const [i, p] of wow) {
    if (!String(p.imagePrompt || "").toLowerCase().startsWith(WOW_FRAMING)) {
      failures.push(`עמ' ${i} מסומן וואו אך אינו נפתח ב-"${WOW_FRAMING}"`);
    }
  }

  // 8. the plot fields exist. Whether they are GOOD is the owner's call; whether
  // they were written at all is arithmetic.
  for (const [k, he] of [["goal", "מטרה"], ["obstacle", "מכשול"], ["twist", "תפנית"], ["ending", "סוף"]]) {
    if (!String(plan.plot?.[k] || "").trim()) failures.push(`העלילה לא הוכרזה: ${he}`);
  }
  const roleless = secondary.filter(c => !c.role).map(c => c.id);
  if (roleless.length) failures.push(`דמויות בלי תפקיד מוצהר בעלילה: ${roleless.join(", ")}`);
  if (!pages.some(p => p.humour === true)) failures.push(`אין עמוד הומור מסומן`);
  if (!pages.some(p => p.warmth === true)) failures.push(`אין עמוד חום מסומן`);

  // ── judgement: printed, never blocking ────────────────────────────────────
  judgement.push(`מטרה: ${plan.plot?.goal || "—"}`);
  judgement.push(`מכשול: ${plan.plot?.obstacle || "—"}`);
  judgement.push(`תפנית: ${plan.plot?.twist || "—"}`);
  judgement.push(`סוף: ${plan.plot?.ending || "—"}`);
  for (const c of secondary) {
    judgement.push(`תפקיד ${c.id}${isCompanion(c) ? " (מלווה, לא נספר)" : isMetInStory(c) ? " (נפגש בסיפור)" : ""}: ${c.role || "—"}`);
  }
  const humourPages = pages.map((p, i) => [i, p]).filter(([, p]) => p.humour === true).map(([i]) => i);
  const warmthPages = pages.map((p, i) => [i, p]).filter(([, p]) => p.warmth === true).map(([i]) => i);
  judgement.push(`עמוד הומור: ${humourPages.length ? humourPages.map(i => `עמ' ${i}`).join(", ") : "—"}`);
  judgement.push(`עמוד חום: ${warmthPages.length ? warmthPages.map(i => `עמ' ${i}`).join(", ") : "—"}`);
  judgement.push(`עמוד וואו: ${wow.length ? wow.map(([i]) => `עמ' ${i}`).join(", ") : "—"}`);

  return {
    blocking: failures.length === 0,
    failures,
    judgement,
    standard: s,
    // Carried so formatPlan can mark a hero entry with the same test that was
    // used to measure, instead of a second copy of the rule.
    childName,
    counts: {
      places: distinct.size,
      worstRun,
      worstRunAt: worstAt,
      cast: counted.length,
      companions: companions.length,
      met: met.length,
      situations: distinctSituations.size,
      // Every declared deed with the pages it is on, so a report or a sheet can
      // show the spread without recomputing it. The owner's rule that an
      // invisible count measures nothing applies here too: the cap above blocks,
      // and this makes the distribution readable even on a book that passed.
      deeds: Object.fromEntries([...deedPages].map(([d, on]) => [d, on])),
      worstDeed: [...deedPages].reduce((a, b) => (b[1].length > a[1].length ? b : a), ["", []])[1].length,
      // The spot spread, same reasoning as the deeds above: the cap blocks, and
      // this makes the distribution readable on a book that passed. A group of
      // exactly two is legal and is still the thing her eye should land on.
      spots: groupsBySpot.length,
      worstSpot: groupsBySpot.reduce((a, g) => Math.max(a, g.size), 0),
      // The cover's declarations, carried so a report or a sheet can show what
      // the cover was composed as without re-reading the story.
      coverFromPage: Number.isInteger(coverFrom) ? coverFrom : null,
      coverAngle: coverAngle in COVER_ANGLES ? coverAngle : "",
      wowPages: wow.length,
    },
  };
}

// ── the plan, for the owner's eye, before anything is paid for ──────────────
// Owner ruling 2026-12-07: "show me the scene plan of each book — places,
// characters, situations, wow pages — before we pay for a single illustration."
// Everything here comes from the writer's own declarations, so what she reads is
// what the illustrator will be told.
export function formatPlan(story, measurement) {
  const plan = story?.scenePlan || { places: [], cast: [], plot: {} };
  const pages = story?.pages || [];
  const placeName = (id) => plan.places.find(p => p.id === id)?.name || id || "—";
  const castName = (id) => {
    const c = plan.cast.find(x => x.id === id);
    return c ? (c.nameInStory || c.id) : id;
  };
  const L = [];
  L.push(`כותרת: ${story?.title || "—"}`);
  L.push(`כותרת משנה: ${story?.subtitle || "—"}`);
  L.push(`התקן שחל: ${measurement?.standard?.label || "—"}${measurement?.standard?.settled === false ? "  (טרם הוכרע — זו הזרוע הנבדקת)" : ""}`);
  L.push("");
  L.push(`מקומות (${plan.places.length}):`);
  for (const p of plan.places) {
    const on = pages.map((pg, i) => [i, pg]).filter(([, pg]) => pg.place === p.id).map(([i]) => i);
    L.push(`  ${p.id.padEnd(14)} ${p.name} — עמודים ${on.length ? on.join(", ") : "אף אחד"}`);
    if (p.look) L.push(`                 ${p.look}`);
  }
  L.push("");
  const heroName = measurement?.childName || "";
  const nonHero = plan.cast.filter(c => !isHeroEntry(c, heroName));
  L.push(`דמויות משנה נספרות (${nonHero.filter(c => !isCompanion(c)).length}) + מלווים (${nonHero.filter(isCompanion).length}):`);
  for (const c of plan.cast) {
    const on = pages.map((pg, i) => [i, pg]).filter(([, pg]) => (pg.characters || []).includes(c.id)).map(([i]) => i);
    // A hero entry is shown rather than hidden: it is a declaration error the
    // owner should see, and the look in it is NOT spliced into any prompt.
    const hero = isHeroEntry(c, heroName) ? "  ← הגיבור, לא דמות משנה — לא מודבק לאף פרומפט" : "";
    const kind = isHeroEntry(c, heroName) ? ""
      : isCompanion(c) ? "  ← מלווה מהבקשה, לא נספר"
      : isMetInStory(c) ? "  ← נפגש בתוך הסיפור, נספר"
      : "  ← נספר";
    L.push(`  ${(c.nameInStory || c.id)} (${c.id}) — עמודים ${on.length ? on.join(", ") : "אף אחד"}${hero}${kind}`);
    L.push(`      מראה קבוע: ${c.look || "— חסר"}`);
    L.push(`      תפקיד:     ${c.role || "— חסר"}`);
  }
  L.push("");
  L.push(`עלילה — לעין שלך, לא נחסם:`);
  L.push(`  מטרה:  ${plan.plot?.goal || "—"}`);
  L.push(`  מכשול: ${plan.plot?.obstacle || "—"}`);
  L.push(`  תפנית: ${plan.plot?.twist || "—"}`);
  L.push(`  סוף:   ${plan.plot?.ending || "—"}`);
  L.push("");
  // The deed spread, as a block rather than only as a column, because the thing
  // that failed in 58ed6731 is a DISTRIBUTION and a column of twelve rows does
  // not show one. Printed whether the gate passed or not.
  const deedSpread = new Map();
  pages.forEach((p, i) => {
    const d = String(p.deed || "").toLowerCase();
    if (!d) return;
    if (!deedSpread.has(d)) deedSpread.set(d, []);
    deedSpread.get(d).push(i);
  });
  if (deedSpread.size) {
    L.push(`פעולות מרכזיות (${deedSpread.size} שונות, מקסימום ${MAX_SAME_DEED} עמודים לפעולה):`);
    for (const [d, on] of [...deedSpread].sort((a, b) => b[1].length - a[1].length)) {
      L.push(`  ${(DEEDS[d] || d).padEnd(16)} ${on.length} עמודים — ${on.map(i => `עמ' ${i}`).join(", ")}${on.length > MAX_SAME_DEED ? "  ← מעל התקרה" : ""}`);
    }
    L.push("");
  }
  // The spot spread, printed for the same reason the deed spread is: what failed
  // on 0c297fe6 is a DISTRIBUTION over thirteen pictures, and a column of twelve
  // rows cannot show one. Printed whether the gate passed or not, and sorted
  // biggest first, because the biggest group is the one her eye is being asked
  // about. The cover appears in it by name.
  const spotSpread = spotGroups(story).sort((a, b) => b.size - a.size);
  if (spotSpread.length) {
    L.push(`נקודות מדויקות (${spotSpread.length} שונות, מקסימום ${MAX_SAME_SPOT} תמונות לנקודה, הכריכה נספרת):`);
    for (const g of spotSpread) {
      L.push(`  ${formatSpotGroup(g)}${g.size > MAX_SAME_SPOT ? "  ← מעל התקרה" : ""}`);
    }
    L.push("");
  }
  // The cover, printed with the page it re-uses — because the duplicate that
  // started this work (cover ↔ page 8 of 58ed6731) was a PAIR, and a plan that
  // shows the cover alone cannot show a pair. The composition sentence is
  // printed verbatim: it is the string the illustrator is actually sent, not a
  // description of it.
  const cFrom = story?.coverFromPage;
  const cAng = String(story?.coverAngle || "").trim().toLowerCase();
  L.push(`הכריכה — אותו רגע, קומפוזיציה אחרת:`);
  L.push(`  הרגע:  ${story?.coverMoment || "— חסר"}`);
  L.push(`  העמוד: ${Number.isInteger(cFrom) ? `עמ' ${cFrom}` : "— לא הוכרז"}`);
  L.push(`  זווית: ${COVER_ANGLES[cAng] || (cAng ? `${cAng} ← לא ברשימת זוויות הכריכה` : "— חסרה")}`);
  const cSent = coverCompositionSentence(story);
  L.push(`  מה נשלח לאיור: ${cSent || "— כלום, אין זווית חוקית"}`);
  L.push("");
  L.push(`העמודים:`);
  for (const [i, p] of pages.entries()) {
    const flags = [p.wow && "וואו", p.humour && "הומור", p.warmth && "חום",
                   Number.isInteger(cFrom) && i === cFrom && "הרגע של הכריכה"].filter(Boolean).join("+");
    L.push(`  עמ' ${String(i).padStart(2)} | ${placeName(p.place).padEnd(18)} | ${
      (SITUATIONS[String(p.situation || "").toLowerCase()] || p.situation || "—").padEnd(12)} | ${
      (DEEDS[String(p.deed || "").toLowerCase()] || p.deed || "—").padEnd(14)} | ${
      (p.characters || []).map(castName).join(", ") || "—"}${flags ? `  [${flags}]` : ""}`);
    L.push(`         נקודה: ${p.spot || "— חסרה"}`);
    if (p.sceneChange) L.push(`         מה השתנה: ${p.sceneChange}`);
  }
  if (measurement) {
    L.push("");
    L.push(measurement.blocking
      ? `שער חוק 4: עובר — ${measurement.counts.places} מקומות, ${measurement.counts.spots} נקודות מדויקות (הגדולה: ${measurement.counts.worstSpot} תמונות), רצף ${measurement.counts.worstRun}, ${measurement.counts.cast} דמויות נספרות (מהן ${measurement.counts.met} שנפגשות בסיפור) + ${measurement.counts.companions} מלווים, ${measurement.counts.situations} סוגי סיטואציה, ${Object.keys(measurement.counts.deeds || {}).length} פעולות מרכזיות שונות (הגדולה: ${measurement.counts.worstDeed}), כריכה מעמ' ${measurement.counts.coverFromPage}`
      : `שער חוק 4: נכשל — ${measurement.failures.length} כשלים:`);
    for (const f of measurement.failures) L.push(`  ✗ ${f}`);
  }
  L.push("");
  L.push(`מה התוכנית הזאת לא מוכיחה: המקומות נספרים לפי מה שהכותב הצהיר, לא לפי`);
  L.push(`ניתוח הסצנה. אם הוא קרא לשתי סצנות שונות באותו שם, או לאותה סצנה בשני`);
  L.push(`שמות — החשבון לא יידע. זאת בדיוק הסיבה שהתוכנית מוצגת לעין לפני איור.`);
  return L.join("\n");
}

// The customer's request beats the standard — but it is NOT read out of her free
// text. "בבית" in a story idea can mean "the whole story at home" or "it starts
// at home"; a check cannot tell those apart, and the one that guesses wrong
// either invents a journey she did not want or waives the standard she did. So
// this only ever WARNS, and the waiver is an explicit flag somebody sets.
const SINGLE_PLACE_HINTS = ["רק ב", "כל הסיפור ב", "לא לצאת", "בבית בלבד", "במקום אחד", "only at", "entire story at", "stays at home", "stays in"];
export function shouldWarnAboutSinglePlace(storyIdea = "") {
  const t = String(storyIdea).toLowerCase();
  const hits = SINGLE_PLACE_HINTS.filter(h => t.includes(h.toLowerCase()));
  return hits.length ? hits : null;
}
