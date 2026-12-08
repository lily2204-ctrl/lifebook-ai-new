// director.js — the art director stage. Owner work order 2026-12-08.
//
// ── The complaint it exists to answer, in the owner's words ─────────────────
//
// "There are different places, but every page looks the same: Noam in the
// middle, mum beside him, the teddy in his hands, the camera at eye level. The
// place is only a backdrop. No creativity, no life in the background, no
// surprise, almost no wow. The ducks cover is the standard."
//
// And her diagnosis, which is the whole design of this file: the cover is
// DESIGNED AS A PICTURE, while the twelve pages are TRANSLATIONS OF THE TEXT.
// The age-3 text is simple, so the illustration came out simple. In a good
// picture book the illustration tells more than the text does.
//
// ── Why a separate stage and not another clause in the writing prompt ───────
//
// Because the writer is answering a different question. It is holding twelve
// Hebrew sentences at an age-3 reading level, law 3's word list, law 4's places
// and cast, the variety draw, the outfit, the hands — and the imagePrompt is
// the last field it fills on each page. Asking the same call to also be an art
// director produced, measurably, a literal restatement of the sentence it had
// just written. This stage reads the FINISHED story and designs the pictures
// with nothing else to carry.
//
// The text does not change by a single word. This stage never touches `text`.
//
// ── Framing and angle are two different things, and that is the point ───────
//
// The writer already chooses a FRAMING — how far away the camera is: wide
// establishing / full-body / medium / close-up. That is the axis that was
// already varied, and varying it did not help, because near-or-far is not what
// makes a picture. The director chooses an ANGLE — where the camera IS: above,
// below, behind, through something, across a space. The writer's framing is
// kept untouched and the angle is composed in front of it BY CODE:
//
//     "Full-body shot, from below, looking up at the hero. <scene>"
//
// Two things follow from composing rather than asking. composition-gate.js
// still finds its framing at the start of the string and keeps working, and the
// angle is present by construction, so there is no string-shape rule for a
// model to get wrong. This is the lesson this project has now learned in four
// separate places: the engine splices, the model supplies content.
//
// ── The angle list is face-safe on purpose ──────────────────────────────────
//
// The obvious angle list contains a silhouette, a shot from behind the head and
// a reflection-only shot. All three are a straight breach of law 1: the child
// must be recognised immediately on EVERY page, and a back of a head is not a
// recognisable child. A camera idea does not get to suspend the supreme law.
// So every angle below leaves the face visible, the reflection angle keeps the
// hero in frame BESIDE the reflection, the over-the-shoulder angle requires the
// hero turned, and the rule text says it again in words.
//
// ── What blocks and what does not ──────────────────────────────────────────
//
// Owner ruling, repeated from law 4 and applied here unchanged: COUNTS BLOCK,
// JUDGEMENT DOES NOT. How many distinct angles, how many pages carry background
// life, whether the side-story creature is on every page, whether there is an
// imagination page — a machine cannot be wrong about those. Whether the idea is
// beautiful, whether the background feels alive, whether there is any wow — that
// is printed for the owner's eye and never blocks. A gate that blocks on a guess
// fails good books for a reason nobody can check.

// ── the angles ──────────────────────────────────────────────────────────────
// English key = the exact phrase composed into the prompt. Hebrew = the owner's
// report only, never sent to the illustrator.
export const ANGLES = {
  "from high above, looking down at the hero":
    "מלמעלה, מביט מטה על הילד",
  "from down at ground level, the camera resting on the floor":
    "מגובה הרצפה",
  "from below, looking up at the hero":
    "מלמטה כלפי מעלה",
  "from behind the hero's shoulder, the hero turned enough that the face is still visible":
    "מאחורי הכתף — הפנים עדיין נראות",
  "framed through an object in the foreground":
    "ממוסגר דרך חפץ בחזית",
  "framed through a doorway, a window or a gap":
    "ממוסגר דרך פתח, חלון או סדק",
  "from across the space, the hero small inside a large world":
    "מרחוק — ילד קטן בעולם גדול",
  "with the hero and the hero's reflection in water, glass or a mirror both in frame":
    "הילד והבבואה שלו יחד בפריים",
  "from one side, the hero in three-quarter profile":
    "מהצד, שלושת־רבעי פרופיל",
  "on a tilted diagonal":
    "באלכסון",
  "past a second character standing in the foreground, the hero beyond them":
    "מעבר לדמות שעומדת בחזית",
  "from inside or underneath the thing the hero is looking into":
    "מתוך הדבר שהילד מסתכל לתוכו",
  "at eye level with a small creature low on the ground, the hero leaning into frame":
    "בגובה יצור קטן על הקרקע",
  "from up among the branches or the high corner of the room, looking down at an angle":
    "מלמעלה באלכסון — מהענפים או מפינת החדר",
  "very close to a detail in the foreground, the hero sharp behind it":
    "קרוב מאוד לפרט בחזית, הילד חד מאחוריו",
  "from the far end of a path, a corridor or a row, the hero coming toward the camera":
    "מקצה השביל או המסדרון, הילד מתקדם אל המצלמה",
};

// The framings the writer chooses from. Copied in shape from composition-gate.js
// because this file must know which prefix it is preserving — longest-first so
// "medium shot" cannot shadow a longer one sharing a prefix.
const FRAMINGS = ["wide establishing shot", "full-body shot", "medium shot", "close-up"];

// Her wording was literal — "a different camera angle on every page" — so the
// requirement is literal too: twelve pages, twelve different angles, chosen from
// sixteen. If this starts failing book after book, the NUMBER is what to
// revisit, not the rule; lower it here and nothing else changes.
export const ALL_ANGLES_DISTINCT = true;

// Not twelve. A page where the hero is alone in a box under the bed at night, or
// the quiet page law 4 asks for, legitimately has nothing alive behind it — and
// a rule demanding background life on all twelve would force a crowd into the
// one page that has to be still. Eight of twelve means most pages carry a world
// and a few are allowed to be empty on purpose. The number is the owner's to
// move; it is one constant.
export const MIN_BACKGROUND_LIFE = 8;

// "1-2 imagination pages", in her words. Two is the ceiling and it is a real
// ceiling: the magic stops reading as magic if it is on a quarter of the book.
export const IMAGINATION_MIN = 1;
export const IMAGINATION_MAX = 2;

// ── the prompt block ────────────────────────────────────────────────────────

export function directorRules({ childGender = "", story = {} } = {}) {
  const hero = /בת|girl|female|נקבה/i.test(String(childGender)) ? "the young storybook heroine" : "the young storybook hero";
  const plan = story?.scenePlan || { places: [], cast: [] };
  const places = (plan.places || []).map(p => `    ${p.id} = ${p.name}${p.look ? ` — ${p.look}` : ""}`).join("\n") || "    (none declared)";
  const cast = (plan.cast || []).map(c => `    ${c.id} = ${c.nameInStory || c.id}${c.companion ? " (the child's own companion)" : ""}${c.look ? ` — ${c.look}` : ""}`).join("\n") || "    (none declared)";

  return `You are the ART DIRECTOR of a printed children's picture book. The story is FINISHED and you may not change one word of it. Your only job is to design the twelve illustrations.

THE PROBLEM YOU ARE HERE TO FIX
The twelve pages currently look alike: the hero in the middle of the frame, the same companion in the hands, the camera at eye level, the place behind as flat backdrop. The cover of this same book was designed as a PICTURE and it works. Design every one of the twelve pages the way that cover was designed.
The text of this book is written for a very young child and is therefore short and plain. That is not a reason for the picture to be plain. The illustration must tell MORE than the sentence does — what the sentence does not have room for.

DECLARED PLACES (use the ids, do not invent a place):
${places}
DECLARED CHARACTERS (use the ids; their fixed looks are added to the prompt by the engine — never describe them again):
${cast}

WHAT YOU MUST DO, PAGE BY PAGE

1. ANGLE. Choose where the camera IS. Every one of the twelve pages gets a DIFFERENT angle, chosen from this list and written back EXACTLY as spelled here:
${Object.keys(ANGLES).map(a => `   - "${a}"`).join("\n")}
   Do not pick an angle because it is unused — pick the one that makes that page's moment land, and let the spread of angles follow. The engine writes the angle into the prompt for you; do not write it into the scene yourself.
   WHATEVER THE ANGLE, THE HERO'S FACE IS VISIBLE AND RECOGNISABLE. Never a silhouette, never the back of a head, never a face hidden behind an object or turned away. The camera may be anywhere; the face is always readable.

2. LIFE IN THE BACKGROUND. Behind the moment, the world is doing something of its own — other children, a grown-up, a dog, birds, a cat on a wall, someone hanging washing, a cyclist, a market stall being packed up. Name it specifically, in one sentence, and make it belong to THAT place at THAT moment. Not "people in the background": "two older boys kicking a ball against the wall at the far end of the yard". At least ${MIN_BACKGROUND_LIFE} of the twelve pages must have it. A page may be left empty behind the hero only when the story needs stillness there — a night page, a hiding page, a last quiet page — and you may leave "backgroundLife" empty on those.

3. THE SIDE STORY. Invent ONE small creature that appears on EVERY SINGLE PAGE and is never mentioned anywhere in the text. A sparrow, a ginger cat, a ladybird, a street dog, a small lizard. Declare it once with a fixed look, and then on each page say where it is and what it is doing. It has its own tiny arc across the twelve pages — it follows, it watches, it gets into trouble, it is there at the end. A child re-reading the book should find it. It is NEVER part of the words, only of the pictures, and it never has the hero's face.

4. ONE OR TWO IMAGINATION PAGES. On ${IMAGINATION_MIN} or ${IMAGINATION_MAX} pages — no more — the illustration shows what the play FEELS like rather than what it looks like: the cardboard box is a real train thundering down a real track, the puddle is an ocean, the blanket fort is a cave with real stalactites. The hero stays the hero, in the same outfit, really there inside it. The text on that page does not change and does not need to mention any of it.

5. NOT EVERY CHARACTER ON EVERY PAGE. A character belongs in the frame when she is part of that moment, and not otherwise. If the page's words do not have her in them, she may be left out — and some pages should be the hero alone with the world. Never drop a character whose name is written in that page's text.

6. THE SCENE ITSELF. Rewrite the illustration instruction for the page: what is happening, where, which objects, which characters, what the hands are doing. Write it as a picture somebody could paint, not as a restatement of the sentence. Keep it to the page's own moment and its own place.
   - NEVER describe ${hero}'s appearance: not hair, not eyes, not skin, not face, not age, not build, not identifying marks. The identity comes from a photograph at illustration time, and words about appearance make the child drift into a different child. Refer to the hero only as "${hero}".
   - NEVER write clothing. The outfit is added by the engine.
   - NEVER write the camera framing or the angle. Both are added by the engine.
   - NEVER re-describe a declared character. The engine splices their fixed look from the list above.
   - Write places and characters in NATURAL ENGLISH PROSE, using their NAME and never their id. "on the path by the pond", not "on pond-path"; "in the living room", not "in living-room"; "the older girl", not "Older-girl"; "his mother", not "mother". The ids belong ONLY in the "characters" field, which the engine reads. An id written into the scene is read by the illustrator as a strange proper noun and it shows in the picture.
   - "hands" is a PHRASE that completes the sentence "The hero's hands are ___". Start it with a lowercase -ing word: "gripping the rail", not "Gripping the rail".
   - ENGLISH ONLY, in every field you return, including names. Hebrew letters inside an image instruction make the illustrator try to draw lettering.

RETURN ONLY JSON:
{
  "sideStory": { "name": "short English name for the creature", "look": "its fixed appearance, one sentence, same on every page" },
  "pages": [
    {
      "angle": "exactly one phrase from the list above",
      "scene": "the rewritten illustration instruction, English, no framing, no angle, no clothing, no hero appearance",
      "hands": "what the hero's hands are doing on this page, English, a short phrase",
      "backgroundLife": "one sentence of specific life behind the moment, English — or \\"\\" on a deliberately still page",
      "sideStory": "where the creature is and what it is doing on this page, English — required on all twelve",
      "imagination": false,
      "imaginationDetail": "on an imagination page only: what the real thing becomes, English. Otherwise \\"\\"",
      "characters": ["ids of the declared characters who are in this frame"]
    }
  ]
}
Exactly ${(story?.pages || []).length || 12} entries in "pages", in the same order as the story.`;
}

export function buildDirectorPrompt(story, opts = {}) {
  const pages = story?.pages || [];
  const body = pages.map((p, i) => [
    `PAGE ${i}`,
    `  text (do not change, Hebrew): ${String(p.text || "").trim()}`,
    `  place id: ${p.place || "—"}`,
    `  situation: ${p.situation || "—"}`,
    `  characters the writer put here: ${(p.characters || []).join(", ") || "—"}`,
    `  the writer's framing: ${framingOf(p) || "—"}  (keep it; the engine re-attaches it)`,
    `  the writer's instruction, which you are replacing: ${String(p.imagePrompt || "").trim()}`,
  ].join("\n")).join("\n\n");

  const cover = String(story?.coverMoment || "").trim();
  return `${directorRules({ ...opts, story })}

THE COVER OF THIS BOOK — this is the standard the twelve pages have to reach:
${cover || "(none)"}

THE STORY:

${body}`;
}

// The writer's framing, read off the front of its own imagePrompt. Returns "" if
// it did not use one — in which case the engine falls back below rather than
// inventing a distance the writer did not choose.
function framingOf(page) {
  const lower = String(page?.imagePrompt || "").toLowerCase();
  return FRAMINGS.find(f => lower.startsWith(f)) || "";
}
const FRAMING_FALLBACK = "Full-body shot";

function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

// ── parsing ─────────────────────────────────────────────────────────────────
// Tolerant on shape, exactly like parseScenePlan: a missing field becomes an
// empty one and the measurement reports it. Parsing must never throw.
export function parseDirection(data) {
  const str = (v) => String(v ?? "").trim();
  return {
    sideStory: {
      name: str(data?.sideStory?.name),
      look: str(data?.sideStory?.look),
    },
    pages: (Array.isArray(data?.pages) ? data.pages : []).map(p => ({
      angle:             str(p?.angle),
      scene:             str(p?.scene),
      hands:             str(p?.hands),
      backgroundLife:    str(p?.backgroundLife),
      sideStory:         str(p?.sideStory),
      imagination:       p?.imagination === true,
      imaginationDetail: str(p?.imaginationDetail),
      characters: (Array.isArray(p?.characters) ? p.characters : []).map(c => str(c)).filter(Boolean),
    })),
  };
}

// ── the side-story look, spliced in by code ─────────────────────────────────
// Same reasoning as law 4's castLookSentence, and the same protection: this IS
// appearance text, it is deliberate, it belongs to an invented creature and not
// to the child, and law 1.3's stripper must not touch it. "Never the hero's
// face" is law 1.4, restated at the point of use.
export function sideStorySentence(direction, protect = (s) => s) {
  const look = String(direction?.sideStory?.look || "").trim();
  if (!look) return "";
  // No leading space inside the sentinels, exactly like law 4's castLookSentence:
  // what is protected is the sentence, not the whitespace around it. The caller
  // adds the spacing.
  return protect(`The same small creature appears on every page of this book and looks exactly the same every time: ${look.replace(/\s*[.;]\s*$/, "")}. It never has the hero's face.`);
}

// ── applying the direction to the story ─────────────────────────────────────
// Returns a NEW story. The original is never mutated, so a direction that fails
// measurement can simply be dropped and the writer's own prompts shipped.
//
// Two things are enforced here in code rather than trusted to the model:
//   1. A character whose declared name is written in the page's TEXT cannot be
//      dropped from the picture. Law 4 blocks exactly this failure in the other
//      direction and there is no reason the director gets to cause it.
//   2. The framing is re-attached from the writer's own prompt. The director is
//      never given the chance to change how far away the camera is.
export function applyDirection(story, direction, { compose, protect = (s) => s, childName = "" } = {}) {
  const pages = story?.pages || [];
  const cast = (story?.scenePlan?.cast || []);
  const castIds = new Set(cast.map(c => c.id));
  const restored = [];
  const side = sideStorySentence(direction, protect);

  const out = pages.map((p, i) => {
    const d = direction?.pages?.[i];
    if (!d || !d.scene) return p;

    // 1. characters the director dropped but the words still contain.
    const kept = d.characters.filter(id => castIds.has(id));
    const must = cast
      .filter(c => c.nameInStory && String(p.text || "").includes(c.nameInStory))
      .map(c => c.id);
    for (const id of must) {
      if (!kept.includes(id)) { kept.push(id); restored.push(`עמ' ${i}: "${id}"`); }
    }

    // 2. the prompt, composed by the engine.
    const framing = framingOf(p) || FRAMING_FALLBACK.toLowerCase();
    const parts = [`${cap(framing)}, ${d.angle}.`, d.scene];
    if (d.backgroundLife) parts.push(d.backgroundLife);
    if (d.imagination && d.imaginationDetail) {
      parts.push(`This page is an imagination page: ${d.imaginationDetail} The hero is really inside it, in the same outfit.`);
    }
    if (d.sideStory) parts.push(d.sideStory);
    let scene = parts.map(s => s.trim().replace(/\s+/g, " ")).filter(Boolean).join(" ");
    if (!/[.!?]$/.test(scene)) scene += ".";
    if (side) scene += ` ${side}`;

    // The hands phrase is spliced mid-sentence — "The hero's hands are ___" —
    // so a sentence-cased answer lands as "...hands are Setting teddy upright".
    // Measured on the first live run, on all twelve pages. The rule asks for
    // lowercase and the code lowers it anyway, because an instruction that is
    // only asked for is an instruction that eventually is not followed. Only the
    // first character, and only when the first word is an -ing verb — which is
    // exactly what the rule asks for and is the one test that cannot mistake a
    // proper noun for a verb. "Settling teddy" is lowered; "Pip's paw" is not.
    const rawHands = d.hands || p.hands || "";
    const hands = /^[A-Z][a-z]*ing\b/.test(rawHands) ? rawHands.charAt(0).toLowerCase() + rawHands.slice(1) : rawHands;

    const built = typeof compose === "function"
      ? compose(scene, p.outfit || story?.outfit || "", hands)
      : scene;

    return { ...p, imagePrompt: built, hands, characters: kept };
  });

  return { story: { ...story, pages: out }, restored };
}

// ── the measurement ─────────────────────────────────────────────────────────
// failures  — counts. These block, and buy one retry.
// judgement — for the owner's eye. These never block.
const HEBREW_CHARS = /[\u0590-\u05FF]/;

export function measureDirection(story, direction) {
  const pages = story?.pages || [];
  const dpages = direction?.pages || [];
  const failures = [];
  const judgement = [];

  if (dpages.length !== pages.length) {
    failures.push(`הבמאי החזיר ${dpages.length} עמודים במקום ${pages.length}`);
  }

  // 1. angles — in the list, and all different.
  const bad = [];
  const empty = [];
  dpages.forEach((d, i) => {
    if (!d.angle) empty.push(i);
    else if (!(d.angle in ANGLES)) bad.push(`עמ' ${i} ("${d.angle}")`);
  });
  if (empty.length) failures.push(`עמודים בלי זווית: ${empty.map(i => `עמ' ${i}`).join(", ")}`);
  if (bad.length) failures.push(`זוויות שאינן ברשימה: ${bad.join(", ")}`);
  const angles = dpages.map(d => d.angle).filter(a => a in ANGLES);
  const distinct = new Set(angles);
  if (ALL_ANGLES_DISTINCT && angles.length && distinct.size < angles.length) {
    const seen = new Map();
    const dupes = [];
    dpages.forEach((d, i) => {
      if (!(d.angle in ANGLES)) return;
      if (seen.has(d.angle)) dupes.push(`עמ' ${seen.get(d.angle)} ועמ' ${i} ("${ANGLES[d.angle]}")`);
      else seen.set(d.angle, i);
    });
    failures.push(`אותה זווית בשני עמודים: ${dupes.join(", ")}`);
  }

  // 2. background life.
  const alive = dpages.map((d, i) => [i, d.backgroundLife]).filter(([, b]) => b);
  if (alive.length < MIN_BACKGROUND_LIFE) {
    failures.push(`עמודים עם חיים ברקע: ${alive.length} (נדרש ${MIN_BACKGROUND_LIFE} מתוך ${pages.length})`);
  }

  // 3. the side story — declared, with a look, and on every page.
  if (!direction?.sideStory?.name) failures.push(`לא הוכרזה דמות סיפור-המשנה`);
  if (!direction?.sideStory?.look) failures.push(`לדמות סיפור-המשנה אין מראה קבוע — בלעדיו הקוד לא יכול להדביק לה מראה זהה בכל עמוד`);
  const missingSide = dpages.map((d, i) => [i, d.sideStory]).filter(([, s]) => !s).map(([i]) => i);
  if (missingSide.length) {
    failures.push(`דמות סיפור-המשנה חסרה בעמודים: ${missingSide.map(i => `עמ' ${i}`).join(", ")} — היא אמורה להיות בכל עמוד`);
  }
  // It must be in the PICTURES and not in the WORDS. A Hebrew story cannot
  // contain an English name by accident, so this almost never fires — it is here
  // because the day the book is English it is the only thing that would catch it.
  const name = String(direction?.sideStory?.name || "").trim();
  if (name) {
    const inText = pages.map((p, i) => [i, p]).filter(([, p]) => String(p.text || "").toLowerCase().includes(name.toLowerCase())).map(([i]) => i);
    if (inText.length) failures.push(`דמות סיפור-המשנה ("${name}") מופיעה בטקסט בעמודים ${inText.join(", ")} — היא אמורה להיות רק בתמונות`);
  }

  // 4. imagination pages.
  const imagine = dpages.map((d, i) => [i, d]).filter(([, d]) => d.imagination === true);
  if (imagine.length < IMAGINATION_MIN || imagine.length > IMAGINATION_MAX) {
    failures.push(`עמודי דמיון: ${imagine.length} (נדרש ${IMAGINATION_MIN}–${IMAGINATION_MAX})`);
  }
  const hollow = imagine.filter(([, d]) => !d.imaginationDetail).map(([i]) => i);
  if (hollow.length) failures.push(`עמודי דמיון בלי תיאור מה הדבר האמיתי הופך להיות: ${hollow.map(i => `עמ' ${i}`).join(", ")}`);

  // 5. not every character on every page. Measured against the WORDS, so a
  // character the story genuinely keeps present on all twelve pages is not a
  // failure — only one the director left in out of habit.
  const cast = (story?.scenePlan?.cast || []);
  for (const c of cast) {
    const onPages = dpages.filter(d => d.characters.includes(c.id)).length;
    if (!dpages.length || onPages < dpages.length) continue;
    const inWords = pages.filter(p => c.nameInStory && String(p.text || "").includes(c.nameInStory)).length;
    if (inWords < pages.length) {
      failures.push(`"${c.nameInStory || c.id}" נמצאת בכל ${onPages} העמודים, אך בטקסט רק ב-${inWords} — זה בדיוק "כל דמות בכל עמוד"`);
    }
  }

  // 6. the scene itself exists, and is English.
  const noScene = dpages.map((d, i) => [i, d.scene]).filter(([, s]) => !s).map(([i]) => i);
  if (noScene.length) failures.push(`עמודים בלי סצנה מחודשת: ${noScene.map(i => `עמ' ${i}`).join(", ")}`);
  const heb = [];
  dpages.forEach((d, i) => {
    for (const [k, v] of [["scene", d.scene], ["hands", d.hands], ["backgroundLife", d.backgroundLife], ["sideStory", d.sideStory], ["imaginationDetail", d.imaginationDetail]]) {
      if (HEBREW_CHARS.test(v)) heb.push(`עמ' ${i}.${k}`);
    }
  });
  if (HEBREW_CHARS.test(direction?.sideStory?.look || "")) heb.push("sideStory.look");
  if (heb.length) failures.push(`עברית בשדות שהמאייר קורא: ${heb.join(", ")}`);

  // 7. characters that do not resolve.
  const castIds = new Set(cast.map(c => c.id));
  const dangling = [];
  dpages.forEach((d, i) => d.characters.forEach(id => { if (!castIds.has(id)) dangling.push(`עמ' ${i} → "${id}"`); }));
  if (dangling.length) failures.push(`דמויות שהבמאי הוסיף ואינן ברשימת הדמויות: ${dangling.join(", ")}`);

  // ── judgement: printed, never blocking ────────────────────────────────────
  judgement.push(`דמות סיפור-המשנה: ${direction?.sideStory?.name || "—"} — ${direction?.sideStory?.look || "—"}`);
  judgement.push(`עמודי דמיון: ${imagine.length ? imagine.map(([i]) => `עמ' ${i}`).join(", ") : "—"}`);
  judgement.push(`עמודים בלי חיים ברקע (במכוון): ${dpages.map((d, i) => [i, d]).filter(([, d]) => !d.backgroundLife).map(([i]) => `עמ' ${i}`).join(", ") || "—"}`);

  return {
    blocking: failures.length === 0,
    failures,
    judgement,
    counts: {
      pages: dpages.length,
      angles: distinct.size,
      backgroundLife: alive.length,
      imagination: imagine.length,
      sideStoryPages: dpages.length - missingSide.length,
    },
  };
}

// ── the plan, for the owner's eye, before anything is paid for ──────────────
// Owner ruling 2026-12-08: "before the illustrations — show me the director's
// plan for each page, so I can approve the ideas before we pay." Everything
// printed here is the director's own declaration, so what she reads is what the
// illustrator will be told.
export function formatDirection(story, direction, measurement) {
  const pages = story?.pages || [];
  const dpages = direction?.pages || [];
  const cast = story?.scenePlan?.cast || [];
  const places = story?.scenePlan?.places || [];
  const castName = (id) => (cast.find(c => c.id === id)?.nameInStory || id);
  const placeName = (id) => (places.find(p => p.id === id)?.name || id || "—");
  const L = [];

  L.push(`תוכנית הבמאי האמנותי — ${story?.title || "—"}`);
  L.push(`דמות סיפור-המשנה: ${direction?.sideStory?.name || "— חסרה"}`);
  L.push(`  מראה קבוע: ${direction?.sideStory?.look || "— חסר"}`);
  L.push("");

  for (let i = 0; i < Math.max(pages.length, dpages.length); i++) {
    const p = pages[i] || {};
    const d = dpages[i] || {};
    L.push(`עמ' ${String(i).padStart(2)} | ${placeName(p.place)}${d.imagination ? "   ★ עמוד דמיון" : ""}`);
    L.push(`   הטקסט (לא משתנה): ${String(p.text || "").trim()}`);
    L.push(`   זווית:   ${ANGLES[d.angle] || d.angle || "— חסרה"}`);
    L.push(`   הסצנה:   ${d.scene || "— חסרה"}`);
    L.push(`   ידיים:   ${d.hands || "—"}`);
    L.push(`   ברקע:    ${d.backgroundLife || "— ריק במכוון"}`);
    L.push(`   הציפור:  ${d.sideStory || "— חסרה"}`);
    if (d.imagination) L.push(`   הדמיון:  ${d.imaginationDetail || "— חסר"}`);
    L.push(`   בפריים:  ${(d.characters || []).map(castName).join(", ") || "הילד לבדו"}`);
    L.push("");
  }

  if (measurement) {
    L.push(measurement.blocking
      ? `שער הבמאי: עובר — ${measurement.counts.angles} זוויות שונות, ${measurement.counts.backgroundLife} עמודים עם חיים ברקע, סיפור-משנה ב-${measurement.counts.sideStoryPages} עמודים, ${measurement.counts.imagination} עמודי דמיון`
      : `שער הבמאי: נכשל — ${measurement.failures.length} כשלים:`);
    for (const f of measurement.failures) L.push(`  ✗ ${f}`);
    L.push("");
    for (const j of measurement.judgement) L.push(`  · ${j}`);
  }

  L.push("");
  L.push(`מה התוכנית הזאת לא מוכיחה: הספירות נכונות — כמה זוויות, כמה עמודים עם`);
  L.push(`חיים ברקע, שהציפור בכל עמוד, שיש עמוד דמיון. האם זה יפה, האם יש וואו,`);
  L.push(`האם הרעיון של עמוד הדמיון טוב — אף אחד מאלה לא נמדד ולא נחסם. זאת בדיוק`);
  L.push(`הסיבה שהתוכנית מוצגת לעין שלך לפני שמשלמים על איור אחד.`);
  return L.join("\n");
}
