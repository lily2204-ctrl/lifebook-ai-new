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
// ── The owner's three corrections to the first plan, 2026-12-08 ─────────────
//
// She approved the direction and sent back three things, all of them the same
// kind of mistake on my side: a count that was satisfied while the picture was
// not. The first plan scored 11 pages of background life — a snail on a leaf, a
// moth on glass, water striders on the pond — and a side character that was a
// ladybird. Every count passed. On a printed 19×28.5 page none of it exists.
//
//   1. The side character must be BIG ENOUGH TO SEE, tied to the plot, and it
//      MUST END. "A side story has to have an ending." Her own example: a lost
//      duckling, hiding on every page, that joins its mother under the bridge.
//   2. Background life must be at a size that is seen on at least half the
//      pages — children, a family, a dog, a cyclist. Tiny detail is still
//      allowed and no longer counts.
//   3. The plan is printed with Hebrew names only.
//
// The lesson for the next gate, written down because it keeps recurring: a
// count that can be satisfied by something invisible is not measuring the thing
// the owner cares about. Scale is now declared and counted, and the one lie a
// machine can catch — "large" on a page whose own sentence says "snail" — blocks.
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

// ── WHAT HAPPENS, NOT WHERE THE CAMERA IS — owner ruling 2026-12-13 ─────────
//
// The ruling, and the evidence behind it, because this is the second time this
// file has been given a variety rule and the first one was aimed at the wrong
// axis.
//
// Book 58ed6731 passed the director's gate in full: twelve pages, sixteen
// angles available, TWELVE DISTINCT ANGLES, zero repeats. The owner opened the
// sheet and found four groups that read as the same picture:
//
//   · the cover and page 8 — the same purple chalk whale, the same two children
//     sitting in its belly, the same high diagonal. Not "similar": the same
//     moment, drawn twice.
//   · pages 9, 10 and 11 — three in a row of: an adult bent over from the left,
//     the hero at the right, the open notebook on a horizontal wooden surface,
//     the kitten on the surface beside it. Three DIFFERENT angles and three
//     different rooms. Still one picture, three times.
//   · pages 3 and 5 — the two children facing each other, the hero holding the
//     notebook out, the kitten between them looking up.
//   · pages 0 and 6 — the hero down low with the notebook and the kitten beside
//     her.
//
// And one the counts could have caught and nobody was counting: the notebook is
// the centre of EIGHT of the twelve pages.
//
// The lesson is the one this project keeps relearning in a new costume. The
// angle gate was satisfied perfectly and the owner's complaint was untouched,
// because camera distance and camera position are not what makes two pictures
// the same picture. WHAT IS HAPPENING, WHO IS IN THE FRAME, HOW THEY ARE
// ARRANGED and WHAT THE PICTURE IS ABOUT are. Those four were never declared,
// so they were never counted, and what is not counted repeats.
//
// Her instruction on the shape of the check was explicit and it corrected mine:
// EVERY PAIR OF PAGES IN THE BOOK, not only neighbours. My first draft checked
// consecutive pages, and measured against her own four groups it would have
// caught exactly one of them — 9↔10. The cover↔8 pair is not adjacent, 3↔5 has
// a page between them, 0↔6 has five.
//
// Closed lists, not free text, for the same reason the angles are a closed
// list: two free-text answers that mean the same thing do not compare equal,
// and a count that cannot see a repeat is not a count.

// The central action of the page — what the hero is DOING, not what the camera
// is doing.
//
// ── A deliberate deviation from the letter of the owner's item 2, and why ────
//
// She wrote "in the director: every page declares a central action". The list
// and the field live in law4.js instead, declared by the WRITER, and the
// director READS it. The reason is that the other arrangement produces a gate
// that cannot be satisfied: the deed is a fact about the story's own sentences,
// so if the text has the hero drawing on ten pages, a director declaring
// independently must either say "drawing" ten times and fail forever, or say
// something the text does not say and hand the illustrator a contradiction.
//
// Nothing is lost by the move. The deed is still declared per page, still from
// a closed list, still capped at three, and the director still counts it here —
// in the every-pair combination rule, where it does the work she asked for. It
// is simply owned where the fact is, and the cap now also buys a REWRITE of the
// text rather than only a redirection of the camera, which is what her item 1
// asked for in the first place.
// MAX_SAME_DEED is imported for the PROMPT, not for a check — the director does
// not enforce the cap, law 4 does, and the director is only told the number so
// its "the deed is not yours to choose" rule can quote it. It was missing from
// this line until 2026-12-14, so buildDirectorPrompt threw ReferenceError on
// every single call, the art director was swallowed by its own catch, and books
// shipped with the writer's plainer imagePrompts behind one warning line.
//
// normaliseObject / sameObject moved DOWN into law4.js on 2026-12-14 and are
// re-exported here so nothing that imported them from this file has to change.
// The move was forced by the spot: law 4 declares it, both files have to compare
// two spellings of it the same way, and a second hand-written copy of that
// comparison is how one of two gates quietly stops measuring.
import {
  DEEDS, MAX_SAME_DEED, MAX_SAME_SPOT_AND_POSE,
  normaliseObject, sameObject, normaliseSpot, sameSpot, spotGroups, formatSpotGroup,
} from "./law4.js";
export { DEEDS, normaliseObject, sameObject, normaliseSpot, sameSpot };

// The closed list of background-life KINDS lives in variety.js with the other
// lotteries, because the kinds are remembered across books the same way the
// opening places are: what recent books leaned on, the next book is told to
// avoid. This file only counts them.
import { BACKGROUND_KINDS, canonicalBackgroundKind } from "./variety.js";
export { BACKGROUND_KINDS };

// How the figures are ARRANGED in the frame. This is the one that catches
// 9-10-11: three different rooms, three different angles, one staging.
// "everyone facing the reader" is on the list for the cover and is forbidden
// inside the book — see THE COVER below.
export const STAGINGS = {
  "face to face": "זה מול זה",
  "side by side": "זה לצד זה",
  "an adult bending over the hero": "מבוגר רכון מעל הגיבור",
  "the hero alone": "הגיבור לבד",
  "the hero small in a large world": "הגיבור קטן בעולם גדול",
  "an object large in the foreground": "חפץ גדול בחזית",
  "a group gathered around the hero": "קבוצה מסביב לגיבור",
  "the hero following someone ahead": "הגיבור הולך אחרי מישהו",
  "two figures far apart across the frame": "שתי דמויות בשני קצות הפריים",
  "the hero high and someone below": "הגיבור גבוה, מישהו מתחת",
  "someone entering the frame from the edge": "מישהו נכנס לפריים מהקצה",
  "the hero in a doorway or gap": "הגיבור בפתח",
  "everyone facing the reader": "כולם פונים אל הקורא",
};

// The cover staging, reserved. It is what makes a cover a cover — the figures
// look out at the child holding the book — and it is exactly what must not
// happen on the page that re-uses the cover's moment.
export const COVER_STAGING = "everyone facing the reader";

// The hero's body. Coarse on purpose: this is a repetition axis, not a pose
// sheet, and a list fine enough to never repeat would never block.
export const POSES = {
  "sitting": "יושב",
  "standing": "עומד",
  "kneeling": "כורע על ברך",
  "crouching": "שפוף",
  "lying": "שוכב",
  "walking": "הולך",
  "running": "רץ",
  "reaching": "מושיט",
  "leaning": "נשען או רכון",
  "climbing": "מטפס",
  "jumping": "קופץ",
  "turning": "מסתובב",
};

// Time of day and weather. Owner ruling 2026-12-13: "a RECOMMENDATION, not a
// gate. The cover is always daylight. A night page or a dark interior gets
// marked on the sheet for the print-brightness check."
//
// It is not a gate for a reason worth keeping: the engine already has an open
// card asking whether "cinematic lighting" in the style string makes the books
// too dark to print well (CLAUDE.md, 2026-11-16). Forcing night pages before
// that is measured would be adding darkness to a book we suspect of being too
// dark. So the director is asked, never blocked, and DARK_LIGHTS is what the
// sheet reads to put a page in front of the owner's eye.
export const LIGHTS = {
  "bright day": "יום בהיר",
  "overcast day": "יום מעונן",
  "golden evening": "ערב זהוב",
  "night": "לילה",
  "dim indoors": "פנים חשוך",
  "rain": "גשם",
};
export const DARK_LIGHTS = new Set(["night", "dim indoors"]);

// ── the caps ────────────────────────────────────────────────────────────────
// Owner's numbers, 2026-12-13. Three for the central object, three for staging,
// four for pose — pose is coarser, so it earns one more. Both are per BOOK, and
// staging additionally may not repeat on neighbours. The deed's own cap of three
// is MAX_SAME_DEED in law4.js, counted there against the writer's text.
export const MAX_SAME_OBJECT = 3;
export const MAX_SAME_STAGING = 3;
export const MAX_SAME_POSE = 4;
// Her rule, kept although it never fired on 58ed6731 (its longest run was 3):
// a book that spends four pages in one room has stopped travelling.
// Since 2026-12-15 this is the DEFAULT only: measureDirection takes the book's
// own law-4 `maxConsecutive` (age 2–4 arm א legally allows 4), and this value
// covers callers that pass no standard. See the place-run check for the book
// that died in the gap between the two numbers.
export const MAX_CONSECUTIVE_PLACE = 3;

// ── the central object, open but normalised ────────────────────────────────
// Open, because the objects of a children's book cannot be enumerated — a kite,
// a torch, a jar of tadpoles, a broken wheel.
//
// Normalised, because an open field is how a cap gets walked around, and this
// one would have been walked around in the obvious way. On 58ed6731 the
// notebook is the centre of eight pages, and the scenes call it "the open
// notebook", "the closed notebook", "the notebook page", "her notebook". Four
// strings, one object, a cap of three never reached.
//
// So: lowercase, drop the article and the possessive, drop a plural s — and
// then treat two objects as the SAME object when one's words are contained in
// the other's. "notebook page" contains "notebook"; "open notebook" contains
// "notebook". That containment rule is the half that does the work.
// The functions themselves are in law4.js — see the import at the top of this
// file for why they had to move down a level. The reasoning above is kept here,
// where the gate that needs it is.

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

// ── the size rule ───────────────────────────────────────────────────────────
// Owner ruling 2026-12-08, on reading the first plan: "background life — not
// only minute details (a snail, a moth, water striders — they will not be seen
// in print). On at least half the pages, life at a size that is seen: other
// children, a family, a dog, a cyclist." And on the side story: "a ladybird is
// too small — on a wide page she will vanish."
//
// The first plan passed every count while failing her eye, and this is exactly
// how: eleven pages of background life, of which a snail on a leaf, a moth on
// glass, water striders, a dragonfly. True, specific, invisible at 19×28.5 cm.
//
// So scale is now DECLARED per page and counted. A declared field can lie, and
// the arithmetic cannot — which is the same split as everywhere else in this
// engine. The lie that is detectable is caught too: a page declared "large"
// whose own sentence names an insect contradicts itself in writing, and that
// blocks.
export const MIN_LARGE_BACKGROUND_LIFE = 6;

// Both of the counts above were satisfied by a book that still had one idea:
// fb75a10a passed with ten living pages, and EIGHT of them were an adult doing
// an errand — a cart pushed, laundry hung, crates carried, a floor swept. Ten
// pages of life, one kind of life. So the kind is now DECLARED per page from
// the closed list in variety.js, and no kind may carry more than this many of
// the twelve pages. Owner ruling 2026-12-14 ("תקרה 3").
export const MAX_SAME_BACKGROUND_KIND = 3;

// The creatures that are too small to survive print, named rather than left to
// the word "small". Used in two places: the side-story character may not BE one,
// and a background sentence declared "large" may not consist of one.
// Butterfly and dragonfly are in the list deliberately. Neither is an insect the
// size of a ladybird, but both are a few millimetres on a printed page at this
// trim, which is the test the owner actually applied. One constant to move.
export const TOO_SMALL = /\b(ladybird|ladybug|beetle|insects?|bugs?|ants?|snails?|slugs?|moths?|bees?|wasps?|spiders?|worms?|caterpillars?|dragonfl(?:y|ies)|butterfl(?:y|ies)|water striders?|grasshoppers?|crickets?|flies|housefly)\b/i;

// "1-2 imagination pages", in her words. Two is the ceiling and it is a real
// ceiling: the magic stops reading as magic if it is on a quarter of the book.
export const IMAGINATION_MIN = 1;
export const IMAGINATION_MAX = 2;

// "The side story must have an ending" — owner ruling 2026-12-08. The first plan
// gave the ladybird twelve beats and no resolution: she crossed the book, rode
// the teddy, landed on a reed, and then the book simply stopped. So the ending
// is now a declared field with a declared page, and the page has to be in the
// back half of the book: an ending on page 2 is not an ending, it is an event
// with ten pages after it. floor(pages/2) — page 6 of twelve.
export const resolutionFloor = (n) => Math.floor(n / 2);

// ── the cover, and the page it was taken from ──────────────────────────────
// Owner ruling 2026-12-13, on finding the cover of 58ed6731 and its page 8 to
// be the same drawing: "the same moment is allowed, but in a COVER
// composition — a different angle and distance from the page, the figures
// facing the reader, room for the title. And the page of that same moment gets
// a clearly different angle."
//
// Two reasons the old design produced the duplicate, both of them ours:
//   · the writer is told to make coverMoment "a moment that already happens on
//     one of the pages" and to write it "exactly like an imagePrompt — action,
//     place, props, other characters, CAMERA FRAMING". So it reproduced the
//     page, framing included, and nothing asked it to compose a cover.
//   · this file then handed the director the cover under the heading "THE COVER
//     OF THIS BOOK — this is the standard the twelve pages have to reach". We
//     showed the director the cover and told it to get there. On page 8 it did.
//     That heading is gone.
//
// The cover is drawn EARLY now, in parallel with the text editing and before
// this stage runs, so the director cannot change it. That is why the cover's
// own composition is declared by the WRITER, which runs first, and why what is
// gated here is the only half still open: the page.
function coverBlock(story) {
  const n = Number(story?.coverFromPage);
  if (!Number.isInteger(n) || n < 0 || n >= (story?.pages || []).length) return "";
  const ang = String(story?.coverAngle || "").trim();
  return `
7. THE COVER AND PAGE ${n}. The cover of this book re-uses the moment of PAGE ${n}. The cover is already composed: the figures look out at the reader${ang ? `, the camera is "${ang}"` : ""}, and the top of the frame is kept clear for the title.
   PAGE ${n} IS NOT THE COVER AGAIN. It must read as a different picture of the same moment:
   - its "angle" may NOT be${ang ? ` "${ang}"` : " the cover's angle"};
   - its "staging" may NOT be "${COVER_STAGING}" — nobody on any page looks out at the reader;
   - compose it from inside the scene, as something happening, not as a portrait.
   Both of those are counted. A book where page ${n} repeats the cover comes back to you.
`;
}

// ── the prompt block ────────────────────────────────────────────────────────

export function directorRules({ childGender = "", story = {}, sideAnimal = null, avoidKinds = [] } = {}) {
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

1b. AND THE ANGLE IS NOT ENOUGH. A real book was built with twelve different angles on twelve pages and still read as four pictures repeated. Moving the camera does not change what the camera is pointed at. So declare these three as well, and vary THEM:

   "mainObject" — the ONE thing this picture is about, in one or two words, no article, singular: "kite", "torch", "chalk box", "broken wheel". No object may be the centre of more than ${MAX_SAME_OBJECT} of the twelve pages. Two names for one thing count as one thing: "notebook", "open notebook" and "notebook page" are all the notebook.

   "staging" — how the figures are ARRANGED in the frame, exactly as spelled:
${Object.keys(STAGINGS).filter(s => s !== COVER_STAGING).map(s => `     - "${s}"`).join("\n")}
     Never on two pages in a row, and never on more than ${MAX_SAME_STAGING} pages in the book. "${COVER_STAGING}" belongs to the cover and may not be used on any page.
     This is the one that catches the failure the angle list could not see: an adult bent over the hero with an object on a table between them, drawn in three different rooms from three different angles, is still the same picture three times.

   "heroPose" — the hero's body, exactly as spelled:
${Object.keys(POSES).map(p => `     - "${p}"`).join("\n")}
     No pose on more than ${MAX_SAME_POSE} of the twelve pages.
     AND THE POSE IS WHERE YOU ANSWER FOR THE SPOT. Each page below carries a "spot" — the exact point inside its place where the picture is made, "the table", "the window sill", "the gate". The writer chose it and you cannot move it. Where the writer left two or three pages at the SAME spot, those pages are in real danger of being one picture, and the body is the strongest thing you still control there: no more than ${MAX_SAME_SPOT_AND_POSE} of the thirteen pictures may share the same spot AND the same pose. THE COVER IS THE THIRTEENTH: it re-uses one page at that page's spot and in that page's pose, so that pair already has two pictures and no other page may join it. If two pages sit at the same table, one of them sits and the other kneels, leans, reaches or stands.

   "light" — the light this page happens in, exactly as spelled: ${Object.keys(LIGHTS).map(l => `"${l}"`).join(", ")}.
     A RECOMMENDATION, not a rule, and it is not counted against you: twelve pages of the same bright afternoon make a flat book, and a story that passes through an evening, a grey sky or a dim room is a better-looking one. Let the story decide; if it truly all happens in one afternoon, say so on all twelve.

   THE DEED IS ALREADY FIXED AND IT IS NOT YOURS TO CHOOSE. Each page below carries a "deed" — the one thing the hero DOES in that page's own sentences, which the writer declared and which is capped at ${MAX_SAME_DEED} pages in the book. It is given to you per page so you can design around it, and you must not contradict it: a page whose deed is "hiding" is not drawn as a page of showing. You vary the object, the arrangement and the body; the writer already varied the deed.

   And the rule that covers what the lists cannot: NO TWO PAGES ANYWHERE IN THE BOOK may share the same deed AND the same set of characters AND the same pose. Not neighbouring pages — any two pages. Two pages with the same deed are allowed and sometimes right; two pages with the same deed, the same people and the same body are one picture drawn twice. This is checked by counting, and a book that breaks it comes back to you.

2. LIFE IN THE BACKGROUND, AT A SIZE THAT IS SEEN. Behind the moment, the world is doing something of its own. Name it specifically, in one sentence, and make it belong to THAT place at THAT moment. Not "people in the background": "two older boys kicking a ball against the wall at the far end of the yard".
   This book is PRINTED, 19 by 28.5 centimetres. A snail on a leaf, a moth on the glass, an insect on the water is invisible at that size, however true it is. So declare the SCALE of the background life on each page:
     "large" = the size of a person or a big animal, visible across the page — other children playing, a family on a bench, a grown-up with a pram, a dog pulling its lead, a cyclist, a man carrying a ladder, ducks squabbling at the bank, washing being taken in.
     "small" = anything below that. A bird on a sill, a squirrel on a fence, a cat in a window. Allowed, and sometimes right — but it does not count.
   At least ${MIN_LARGE_BACKGROUND_LIFE} of the twelve pages must be "large", and at least ${MIN_BACKGROUND_LIFE} of the twelve must have background life of some scale. Never declare "large" for something that is in fact an insect, a snail or a moth.
   AND DECLARE THE KIND of life it is, chosen from this closed list and written back EXACTLY as spelled:
${Object.keys(BACKGROUND_KINDS).map(k => `     - "${k}"`).join("\n")}
   No kind may appear on more than ${MAX_SAME_BACKGROUND_KIND} of the twelve pages. A real book passed every count above while eight of its ten living pages were an adult on an errand — ten pages of life, one idea. The kinds, like the angles, are there to be SPREAD: let each page's place and moment pick its kind, and the spread will follow.${avoidKinds.length ? `
   Recent books of this same child's shelf leaned on: ${avoidKinds.map(k => `"${k}"`).join(", ")}. Prefer the other kinds — reach for one of these only where the page truly asks for it.` : ""}
   A page may be left empty behind the hero only when the story needs stillness there — a night page, a hiding page, a last quiet page — and you may leave "backgroundLife" empty on those.

3. THE SIDE STORY — A CHARACTER, NOT A DETAIL. ONE animal appears on EVERY SINGLE PAGE and is never mentioned anywhere in the text. ${sideAnimal ? `The animal was already DRAWN for this book, like the rest of its skeleton — you do not choose it. It is a ${sideAnimal.typeEn}, and its name is "${sideAnimal.nameEn}" — in Hebrew, "${sideAnimal.nameHe}". Copy all three back exactly: "name" is "${sideAnimal.nameEn}", "nameHe" is "${sideAnimal.nameHe}", and the "look" names it as a ${sideAnimal.typeEn} within its first few words. Its look, what it wants and how its little story ends are still yours to design.` : `Invent it.`} Declare it once with a fixed look, and then on each page say where it is and what it is doing. It is NEVER part of the words, only of the pictures, and it never has the hero's face.
   It must satisfy three things:
   a. BIG ENOUGH TO SEE. At least the size of the hero's two hands together.${sideAnimal ? "" : " A lost duckling, a kitten, a puppy, a stray cat, a rabbit, a pigeon, a chick, a goat kid, a dog."} NOT an insect of any kind: no ladybird, no beetle, no snail, no moth, no bee, no butterfly, no dragonfly${sideAnimal ? " — not in the look, not in the wants" : ""}. On a wide page an insect is a dot and the child will never find it.
   b. TIED TO THE STORY. It is not decoration passing through. Give it one thing it wants, drawn from this book's own world and places: it has lost its mother, it wants what the hero is carrying, it is trying to get somewhere it cannot reach, it is following the smell of something.
   c. IT MUST END. Its own little story is RESOLVED on a named page, in the picture only: it finds its mother, it gets home, it reaches the thing, it is let in, it is fed. Declare which page and what the resolution is. The resolution page must be in the second half of the book — an ending on an early page leaves the rest of the book with nothing to follow. On the pages before it, the want is visible and unsatisfied; on the pages after it, if any, it is settled.

4. ONE OR TWO IMAGINATION PAGES. On ${IMAGINATION_MIN} or ${IMAGINATION_MAX} pages — no more — the illustration shows what the play FEELS like rather than what it looks like: the cardboard box is a real train thundering down a real track, the puddle is an ocean, the blanket fort is a cave with real stalactites. The hero stays the hero, in the same outfit, really there inside it. The text on that page does not change and does not need to mention any of it.

5. NOT EVERY CHARACTER ON EVERY PAGE. A character belongs in the frame when she is part of that moment, and not otherwise. If the page's words do not have her in them, she may be left out — and some pages should be the hero alone with the world. Never drop a character whose name is written in that page's text.

6. THE SCENE ITSELF. Rewrite the illustration instruction for the page: what is happening, where, which objects, which characters, what the hands are doing. Write it as a picture somebody could paint, not as a restatement of the sentence. Keep it to the page's own moment and its own place.
   - NEVER describe ${hero}'s appearance: not hair, not eyes, not skin, not face, not age, not build, not identifying marks. The identity comes from a photograph at illustration time, and words about appearance make the child drift into a different child. Refer to the hero only as "${hero}".
   - NEVER write clothing. The outfit is added by the engine.
   - NEVER write the camera framing or the angle. Both are added by the engine.
   - NEVER re-describe a declared character. The engine splices their fixed look from the list above.
   - Write places and characters in NATURAL ENGLISH PROSE, using their NAME and never their id. "on the path by the pond", not "on pond-path"; "in the living room", not "in living-room"; "the older girl", not "Older-girl"; "his mother", not "mother". The ids belong ONLY in the "characters" field, which the engine reads. An id written into the scene is read by the illustrator as a strange proper noun and it shows in the picture.
   - "hands" is a PHRASE that completes the sentence "The hero's hands are ___". Start it with a lowercase -ing word: "gripping the rail", not "Gripping the rail".
   - ENGLISH ONLY in every field the illustrator reads. Hebrew letters inside an image instruction make the illustrator try to draw lettering. There are exactly two Hebrew fields and they are never sent to the illustrator: "nameHe" and "placeNamesHe", which exist so the owner can read the plan in her own language.
${coverBlock(story)}
RETURN ONLY JSON:
{
  "sideStory": {
    "name": ${sideAnimal ? `"${sideAnimal.nameEn}" — exactly this; the name was drawn for this book` : `"short English name for the animal"`},
    "nameHe": ${sideAnimal ? `"${sideAnimal.nameHe}" — exactly this` : `"the same name in HEBREW — for the owner's plan only, never sent to the illustrator"`},
    "look": "its fixed appearance, one sentence, same on every page, English${sideAnimal ? ` — it must name the animal as a ${sideAnimal.typeEn} within its first few words` : ""}",
    "wants": "the one thing it wants across the book, English, one short phrase",
    "resolvedOnPage": 0,
    "ending": "what happens on that page to settle it, English, one sentence — in the picture only"
  },
  "placeNamesHe": { "place-id": "the Hebrew name of that place, for the owner's plan only" },
  "pages": [
    {
      "angle": "exactly one phrase from the list above",
      "mainObject": "the one thing this picture is about, one or two words, no article, singular",
      "staging": "exactly one phrase from the staging list above",
      "heroPose": "exactly one word from the pose list above",
      "light": "exactly one phrase from the light list above",
      "scene": "the rewritten illustration instruction, English, no framing, no angle, no clothing, no hero appearance",
      "hands": "what the hero's hands are doing on this page, English, a short phrase",
      "backgroundLife": "one sentence of specific life behind the moment, English — or \\"\\" on a deliberately still page",
      "backgroundLifeScale": "\\"large\\" or \\"small\\" — or \\"\\" when backgroundLife is empty",
      "backgroundLifeKind": "exactly one phrase from the kind list above — or \\"\\" when backgroundLife is empty",
      "sideStory": "where the animal is and what it is doing on this page, English — required on all twelve",
      "imagination": false,
      "imaginationDetail": "on an imagination page only: what the real thing becomes, English. Otherwise \\"\\"",
      "characters": ["ids of the declared characters who are in this frame"]
    }
  ]
}
"placeNamesHe" must have an entry for every declared place id above.
Exactly ${(story?.pages || []).length || 12} entries in "pages", in the same order as the story.`;
}

export function buildDirectorPrompt(story, opts = {}) {
  const pages = story?.pages || [];
  const body = pages.map((p, i) => [
    `PAGE ${i}`,
    `  text (do not change, Hebrew): ${String(p.text || "").trim()}`,
    `  place id: ${p.place || "—"}`,
    // The spot, like the deed, is handed over rather than asked for: the writer
    // owns it. Without it in the body, the "answer for the spot with the pose"
    // rule is an instruction about a field the director cannot see — which is
    // exactly the state rule 1b's deed clause was in before 2026-12-14.
    `  spot (fixed by the writer — the exact point in the place; you may not move it): ${p.spot || "—"}`,
    `  situation: ${p.situation || "—"}`,
    // The deed is handed over rather than asked for — see the DEEDS import at
    // the top for why. Without it in the body, rule 1b's "do not contradict the
    // deed" is an instruction about a field the director cannot see.
    `  deed (fixed by the text — design around it, never against it): ${p.deed || "—"}`,
    `  characters the writer put here: ${(p.characters || []).join(", ") || "—"}`,
    `  the writer's framing: ${framingOf(p) || "—"}  (keep it; the engine re-attaches it)`,
    `  the writer's instruction, which you are replacing: ${String(p.imagePrompt || "").trim()}`,
  ].join("\n")).join("\n\n");

  // The cover is shown so the director knows what the cover already is and can
  // compose AWAY from it. It used to be shown under the heading "this is the
  // standard the twelve pages have to reach" — an instruction to imitate it,
  // which page 8 of 58ed6731 followed exactly. See coverBlock() above.
  const cover = String(story?.coverMoment || "").trim();
  const n = Number(story?.coverFromPage);
  const fromPage = Number.isInteger(n) && n >= 0 && n < pages.length ? ` It is the moment of page ${n}, composed as a cover.` : "";
  return `${directorRules({ ...opts, story })}

THE COVER OF THIS BOOK, ALREADY DESIGNED AND ALREADY BEING DRAWN — you cannot change it, and no page may repeat it.${fromPage}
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
  // resolvedOnPage: page 0 is a legal index and a falsy number, so it is read as
  // a number and only a non-number becomes null. `|| null` would have erased it.
  const page = Number(data?.sideStory?.resolvedOnPage);
  const placesHe = {};
  const rawPlaces = data?.placeNamesHe;
  if (rawPlaces && typeof rawPlaces === "object") {
    for (const [k, v] of Object.entries(rawPlaces)) placesHe[str(k)] = str(v);
  }
  return {
    sideStory: {
      name: str(data?.sideStory?.name),
      nameHe: str(data?.sideStory?.nameHe),
      look: str(data?.sideStory?.look),
      wants: str(data?.sideStory?.wants),
      resolvedOnPage: Number.isInteger(page) ? page : null,
      ending: str(data?.sideStory?.ending),
    },
    placeNamesHe: placesHe,
    pages: (Array.isArray(data?.pages) ? data.pages : []).map(p => ({
      angle:             str(p?.angle),
      // Lower-cased on the way in. These three are compared against each other
      // and against closed lists, and a model that answers "Sitting" on one
      // page and "sitting" on the next would make two values out of one and
      // walk straight through every cap below. (There is no `action` here: the
      // deed belongs to the writer — see the DEEDS import at the top.)
      mainObject:        str(p?.mainObject),
      staging:           str(p?.staging).toLowerCase(),
      heroPose:          str(p?.heroPose).toLowerCase(),
      light:             str(p?.light).toLowerCase(),
      scene:             str(p?.scene),
      hands:             str(p?.hands),
      backgroundLife:    str(p?.backgroundLife),
      backgroundLifeScale: /^large$/i.test(str(p?.backgroundLifeScale)) ? "large" : (/^small$/i.test(str(p?.backgroundLifeScale)) ? "small" : ""),
      // Canonicalised at the door (2026-12-15, book 392df674): "a adult…" is
      // the list's "an adult…" with a missed article, not an invented kind.
      // Everything downstream — the gate, the caps, the stored varietyDraw,
      // the owner's plan — sees the canonical key. A phrase that matches no
      // key passes through untouched and fails the gate with its own words.
      backgroundLifeKind: canonicalBackgroundKind(str(p?.backgroundLifeKind).toLowerCase()),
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
  // "The same small creature" is gone from this sentence on purpose. The owner's
  // ruling 2026-12-08 was that the side character was too small to be found on a
  // printed page, so the one word the illustrator was most likely to obey is the
  // one word that must not be there. It now says the opposite, out loud.
  return protect(`The same animal appears on every page of this book and looks exactly the same every time: ${look.replace(/\s*[.;]\s*$/, "")}. Draw it clearly and large enough to be found easily on a printed page — it is a character in the pictures, not a tiny detail. It never has the hero's face.`);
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
    // The ending of the side story is spliced onto its own page by code, next to
    // that page's beat. The director declares WHERE it ends; the illustrator has
    // to be told that this is the page where it ends, or the resolution is just
    // another beat and the little story has no close.
    if (direction?.sideStory?.ending && direction.sideStory.resolvedOnPage === i) {
      parts.push(`This is the page where that animal's own small story is resolved: ${direction.sideStory.ending}`);
    }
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

// The third argument is optional on purpose: every existing caller passes two,
// and a measurement that works without the draw still measures everything the
// draw does not own. When `sideAnimal` IS passed, the echo checks fire: the
// drawn name and type are facts, and the director copying them back wrong is
// exactly the kind of certainty a gate is allowed to block on.
export function measureDirection(story, direction, { sideAnimal = null, maxConsecutivePlace = MAX_CONSECUTIVE_PLACE } = {}) {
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

  // 1b. THE REPETITION GATE — owner ruling 2026-12-13.
  //
  // Everything here is a count over DECLARED values from closed lists. Nothing
  // here is a judgement about whether two pictures feel alike; the owner's eye
  // does that on the sheet, and the visual comparison marks candidates for it.
  // What this gate catches is the kind of sameness a machine can prove: the
  // same declared action, object, arrangement or pose, too many times.
  //
  // Checked over EVERY PAIR, not over neighbours. Her correction, and it was
  // load-bearing: on the book that triggered all of this, a neighbours-only
  // rule would have caught one of her four groups and missed three.
  const vocab = (field, list, label) => {
    const missing = [], unknown = [];
    dpages.forEach((d, i) => {
      const v = d[field];
      if (!v) missing.push(i);
      else if (!(v in list)) unknown.push(`עמ' ${i} ("${v}")`);
    });
    if (missing.length) failures.push(`עמודים בלי ${label}: ${missing.map(i => `עמ' ${i}`).join(", ")}`);
    if (unknown.length) failures.push(`${label} שאינם ברשימה: ${unknown.join(", ")}`);
  };
  vocab("staging", STAGINGS, "העמדה");
  vocab("heroPose", POSES, "תנוחת הגיבור");

  // The cap, written once. `key` groups the pages; `max` is how many may share
  // one group before the book comes back.
  const capped = (key, max, label, pretty = (v) => v) => {
    const groups = new Map();
    dpages.forEach((d, i) => {
      const k = key(d, i);
      if (!k) return;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(i);
    });
    const over = [...groups.entries()].filter(([, idx]) => idx.length > max);
    if (over.length) {
      failures.push(`${label} חוזר ביותר מ-${max} עמודים: ${over.map(([k, idx]) => `"${pretty(k)}" ב-${idx.length} עמודים (${idx.map(i => `עמ' ${i}`).join(", ")})`).join("; ")}`);
    }
    return groups;
  };
  // No cap on the deed here on purpose, and no vocabulary check either: both are
  // measured in law4.js against the writer's own declaration, which is where the
  // fact lives and where a failure buys the rewrite that can actually fix it.
  // Counting it twice would report one defect as two and send the director back
  // for something it cannot change.
  capped(d => (d.staging in STAGINGS ? d.staging : ""), MAX_SAME_STAGING, "העמדה", v => STAGINGS[v] || v);
  capped(d => (d.heroPose in POSES ? d.heroPose : ""), MAX_SAME_POSE, "תנוחת הגיבור", v => POSES[v] || v);

  // The central object is an OPEN field, so it cannot be grouped by equality.
  // Two objects are one object when one's words contain the other's — see
  // sameObject. Pages are walked in order and each joins the first group it
  // matches, so "notebook", "open notebook" and "notebook page" land together.
  const noObject = dpages.map((d, i) => [i, d.mainObject]).filter(([, o]) => !normaliseObject(o)).map(([i]) => i);
  if (noObject.length) failures.push(`עמודים בלי חפץ מרכזי: ${noObject.map(i => `עמ' ${i}`).join(", ")}`);
  const objectGroups = [];
  dpages.forEach((d, i) => {
    if (!normaliseObject(d.mainObject)) return;
    const g = objectGroups.find(x => sameObject(x.name, d.mainObject));
    if (g) { g.pages.push(i); g.spellings.add(String(d.mainObject).trim()); }
    else objectGroups.push({ name: d.mainObject, pages: [i], spellings: new Set([String(d.mainObject).trim()]) });
  });
  const overObject = objectGroups.filter(g => g.pages.length > MAX_SAME_OBJECT);
  if (overObject.length) {
    failures.push(`חפץ מרכזי חוזר ביותר מ-${MAX_SAME_OBJECT} עמודים: ${overObject.map(g => `"${[...g.spellings].join(" / ")}" ב-${g.pages.length} עמודים (${g.pages.map(i => `עמ' ${i}`).join(", ")})`).join("; ")}`);
  }

  // Staging on two pages in a row. Separate from the cap, because three
  // scattered pages are variety and two touching pages are a repeat.
  const runStaging = [];
  for (let i = 1; i < dpages.length; i++) {
    const a = dpages[i - 1].staging, b = dpages[i].staging;
    if (a && a === b) runStaging.push(`עמ' ${i - 1} ו-${i} ("${STAGINGS[a] || a}")`);
  }
  if (runStaging.length) failures.push(`אותה העמדה בשני עמודים רצופים: ${runStaging.join(", ")}`);

  // The combination rule — every pair in the book, which is the whole point.
  // Characters are sorted so that ["mum","hero"] and ["hero","mum"] are one set.
  //
  // The deed comes from the WRITER's page, like the place below: the director
  // does not choose what the hero does, and a rule that compared the director's
  // own re-declaration of it would be comparing two guesses at one fact.
  const deedOf = (i) => String(pages[i]?.deed || "").toLowerCase();
  const combo = (d, i) => [deedOf(i), d.heroPose, [...(d.characters || [])].sort().join("+")].join(" / ");
  const comboPairs = [];
  for (let i = 0; i < dpages.length; i++) {
    for (let j = i + 1; j < dpages.length; j++) {
      // A missing deed or pose is already a failure of its own gate. Skipping it
      // here stops one blank field from matching every other blank field and
      // burying the real report under 66 phantom pairs.
      if (!deedOf(i) || !dpages[i].heroPose) continue;
      if (combo(dpages[i], i) === combo(dpages[j], j)) {
        comboPairs.push(`עמ' ${i} ו-${j} (${DEEDS[deedOf(i)] || deedOf(i)} · ${POSES[dpages[i].heroPose] || dpages[i].heroPose})`);
      }
    }
  }
  if (comboPairs.length) failures.push(`אותה פעולה + אותן דמויות + אותה תנוחה: ${comboPairs.join(", ")}`);

  // The spot + pose cap — the owner's ruling of 2026-12-14, word for word: "same
  // spot + same pose — at most two pages in the book. The cover counts."
  //
  // It lives here and not in law 4 for one reason, and the reason is a fact
  // about order rather than a preference: the SPOT is the writer's and arrives
  // with the story, but the POSE is the director's and does not exist until this
  // stage. A rule needing both can only be counted here — which means it can
  // only stop a book AFTER the cover has been drawn, because the cover starts in
  // parallel with the editing, before the director runs. It still saves the
  // twelve pages, which are ninety per cent of the money. That is stated plainly
  // rather than hidden, because a gate's price is part of the gate.
  //
  // The spot cap on its OWN is in law4.js, blocks before anything is drawn, and
  // is the one that would actually have caught book 0c297fe6 — see MAX_SAME_SPOT
  // there for why this finer pair does not.
  //
  // Pages whose pose is missing are left out: a blank pose is already a failure
  // of the vocab check above, and letting blanks group together would bury the
  // real report under phantom pairs.
  const posesByPage = dpages.map(d => (d.heroPose in POSES ? d.heroPose : ""));
  const overSpotPose = spotGroups(story, { poses: posesByPage })
    .filter(g => g.pose && g.size > MAX_SAME_SPOT_AND_POSE);
  if (overSpotPose.length) {
    failures.push(`אותה נקודה + אותה תנוחה ביותר מ-${MAX_SAME_SPOT_AND_POSE} תמונות (הכריכה נספרת): ${
      overSpotPose.map(g => `${formatSpotGroup(g)} בתנוחת ${POSES[g.pose] || g.pose}`).join("; ")}`);
  }

  // The place run. Read off the WRITER's page.place, not off anything the
  // director declares — the director does not choose where a page happens.
  //
  // Measured against the BOOK's law-4 standard, not a constant of this file
  // (2026-12-15, book 392df674): an age-2–4 arm-א book is TOLD it may spend 4
  // consecutive pages in a place, wrote exactly 4, passed the story gate — and
  // then died here against a hardcoded 3, deterministically, on both attempts,
  // because the retry regenerates the direction and never the places. Two
  // gates measuring one rule by two numbers is not a safety net; it is a trap.
  // The caller passes the same `maxConsecutive` the writer was given; the
  // default of MAX_CONSECUTIVE_PLACE covers callers with no standard at all.
  let runStart = 0;
  const longRuns = [];
  for (let i = 1; i <= pages.length; i++) {
    const same = i < pages.length && pages[i].place && pages[i].place === pages[runStart].place;
    if (!same) {
      const len = i - runStart;
      if (len > maxConsecutivePlace) longRuns.push(`עמ' ${runStart}–${i - 1} (${len} עמודים ב-"${pages[runStart].place}")`);
      runStart = i;
    }
  }
  if (longRuns.length) failures.push(`יותר מ-${maxConsecutivePlace} עמודים רצופים באותו מקום: ${longRuns.join(", ")}`);

  // 1c. the cover and the page it was taken from.
  const coverFrom = Number(story?.coverFromPage);
  const hasCoverFrom = Number.isInteger(coverFrom) && coverFrom >= 0 && coverFrom < pages.length;
  const onCoverStaging = dpages.map((d, i) => [i, d]).filter(([, d]) => d.staging === COVER_STAGING).map(([i]) => i);
  if (onCoverStaging.length) {
    failures.push(`"${STAGINGS[COVER_STAGING]}" היא העמדת הכריכה ואסורה בעמודי הספר: ${onCoverStaging.map(i => `עמ' ${i}`).join(", ")}`);
  }
  if (hasCoverFrom && story?.coverAngle && dpages[coverFrom]?.angle === story.coverAngle) {
    failures.push(`עמ' ${coverFrom} הוא הרגע של הכריכה וקיבל את אותה זווית ("${ANGLES[story.coverAngle] || story.coverAngle}") — הכריכה והעמוד ייראו אותה תמונה`);
  }

  // 2. background life — how many pages have it, and how many at a size that
  // survives print. The second number is the owner's 2026-12-08 ruling.
  const alive = dpages.map((d, i) => [i, d.backgroundLife]).filter(([, b]) => b);
  if (alive.length < MIN_BACKGROUND_LIFE) {
    failures.push(`עמודים עם חיים ברקע: ${alive.length} (נדרש ${MIN_BACKGROUND_LIFE} מתוך ${pages.length})`);
  }
  const big = dpages.map((d, i) => [i, d]).filter(([, d]) => d.backgroundLife && d.backgroundLifeScale === "large");
  if (big.length < MIN_LARGE_BACKGROUND_LIFE) {
    failures.push(`עמודים עם חיים ברקע בגודל שרואים: ${big.length} (נדרש ${MIN_LARGE_BACKGROUND_LIFE} מתוך ${pages.length}) — פרטים זעירים לא נספרים`);
  }
  const unscaled = dpages.map((d, i) => [i, d]).filter(([, d]) => d.backgroundLife && !d.backgroundLifeScale).map(([i]) => i);
  if (unscaled.length) {
    failures.push(`חיים ברקע בלי הכרזת גודל ("large"/"small") בעמודים: ${unscaled.map(i => `עמ' ${i}`).join(", ")}`);
  }
  // The declaration that contradicts itself in writing. A page cannot be "large"
  // and be a snail, and that much a machine can prove.
  const liesBig = big.filter(([, d]) => TOO_SMALL.test(d.backgroundLife))
    .map(([i, d]) => `עמ' ${i} ("${d.backgroundLife.match(TOO_SMALL)[0]}")`);
  if (liesBig.length) {
    failures.push(`הוכרז "גדול" אך מדובר ביצור זעיר: ${liesBig.join(", ")}`);
  }
  // 2b. the KIND — declared from the closed list on every living page, and no
  // kind on more than MAX_SAME_BACKGROUND_KIND pages. The ruling this enforces
  // is written at the constant: fb75a10a, eight errand-adults out of ten.
  const noKind = dpages.map((d, i) => [i, d]).filter(([, d]) => d.backgroundLife && !d.backgroundLifeKind).map(([i]) => i);
  if (noKind.length) {
    failures.push(`חיים ברקע בלי הכרזת סוג בעמודים: ${noKind.map(i => `עמ' ${i}`).join(", ")}`);
  }
  const badKind = dpages.map((d, i) => [i, d])
    .filter(([, d]) => d.backgroundLife && d.backgroundLifeKind && !(d.backgroundLifeKind in BACKGROUND_KINDS))
    .map(([i, d]) => `עמ' ${i} ("${d.backgroundLifeKind}")`);
  if (badKind.length) {
    // The failure string doubles as the retry feedback (server.js appends the
    // failures to the retry prompt), so it quotes the legal keys word for word
    // — owner order 2026-12-15, after the retry repeated the same near-miss.
    failures.push(`סוג חיי רקע שאינו ברשימה: ${badKind.join(", ")} — the legal kinds, word for word: ${Object.keys(BACKGROUND_KINDS).map(k => `"${k}"`).join(", ")}`);
  }
  const kindGroups = capped(
    d => (d.backgroundLife && d.backgroundLifeKind in BACKGROUND_KINDS ? d.backgroundLifeKind : ""),
    MAX_SAME_BACKGROUND_KIND, "סוג חיי הרקע", v => BACKGROUND_KINDS[v] || v,
  );

  // 3. the side story — declared, with a look, big enough to see, tied to the
  // plot, and with an ending on a declared page in the back half of the book.
  if (!direction?.sideStory?.name) failures.push(`לא הוכרזה דמות סיפור-המשנה`);
  if (!direction?.sideStory?.look) failures.push(`לדמות סיפור-המשנה אין מראה קבוע — בלעדיו הקוד לא יכול להדביק לה מראה זהה בכל עמוד`);
  if (!HEBREW_CHARS.test(direction?.sideStory?.nameHe || "")) {
    failures.push(`לדמות סיפור-המשנה אין שם בעברית — התוכנית מוצגת לבעלים בעברית`);
  }
  const sizeHit = TOO_SMALL.exec(`${direction?.sideStory?.name || ""} ${direction?.sideStory?.look || ""}`);
  if (sizeHit) {
    failures.push(`דמות סיפור-המשנה קטנה מדי — "${sizeHit[0]}". בעמוד מודפס 19×28.5 היא נעלמת`);
  }
  if (!direction?.sideStory?.wants) {
    failures.push(`לדמות סיפור-המשנה אין דבר שהיא רוצה — בלעדיו היא קישוט שעובר ולא סיפור`);
  }
  const resolveOn = direction?.sideStory?.resolvedOnPage;
  const floorPage = resolutionFloor(pages.length || 12);
  if (!direction?.sideStory?.ending) {
    failures.push(`לסיפור-המשנה אין סוף — חייב להיות סוף, בתמונה`);
  }
  if (resolveOn === null || resolveOn === undefined) {
    failures.push(`לא הוכרז באיזה עמוד סיפור-המשנה נסגר`);
  } else if (resolveOn < 0 || resolveOn >= (pages.length || 12)) {
    failures.push(`עמוד סיום סיפור-המשנה (${resolveOn}) אינו עמוד בספר`);
  } else if (resolveOn < floorPage) {
    failures.push(`סיפור-המשנה נסגר בעמ' ${resolveOn} — מוקדם מדי. הסיום חייב להיות מעמ' ${floorPage} והלאה`);
  }
  const missingSide = dpages.map((d, i) => [i, d.sideStory]).filter(([, s]) => !s).map(([i]) => i);
  if (missingSide.length) {
    failures.push(`דמות סיפור-המשנה חסרה בעמודים: ${missingSide.map(i => `עמ' ${i}`).join(", ")} — היא אמורה להיות בכל עמוד`);
  }
  // It must be in the PICTURES and not in the WORDS. The ENGLISH name almost
  // never fires on a Hebrew story — it is checked because the day the book is
  // English it is the only thing that would catch it. The HEBREW name is the one
  // that can actually fire here, and it became checkable only once the director
  // started declaring it (2026-12-08), which is a second reason that field pays.
  for (const name of [direction?.sideStory?.name, direction?.sideStory?.nameHe]) {
    const n = String(name || "").trim();
    if (!n) continue;
    const inText = pages.map((p, i) => [i, p]).filter(([, p]) => String(p.text || "").toLowerCase().includes(n.toLowerCase())).map(([i]) => i);
    if (inText.length) failures.push(`דמות סיפור-המשנה ("${n}") מופיעה בטקסט בעמודים ${inText.join(", ")} — היא אמורה להיות רק בתמונות`);
  }
  // 3b. the drawn animal, echoed back exactly. Three equalities a machine can
  // prove: the English name, the Hebrew name, and the type named inside the
  // look. The draw happened before the prompt; a mismatch is the director
  // overriding the lottery, which is the one thing it was told is not its.
  if (sideAnimal) {
    const dn = String(direction?.sideStory?.name || "").trim();
    if (dn.toLowerCase() !== String(sideAnimal.nameEn || "").toLowerCase()) {
      failures.push(`שם הדמות הוגרל — "${sideAnimal.nameEn}" — והבמאי החזיר "${dn || "—"}". ההגרלה קובעת, לא הבמאי`);
    }
    const dh = String(direction?.sideStory?.nameHe || "").trim();
    if (dh !== String(sideAnimal.nameHe || "")) {
      failures.push(`השם בעברית הוגרל — "${sideAnimal.nameHe}" — והבמאי החזיר "${dh || "—"}"`);
    }
    const typeRe = new RegExp(`\\b${String(sideAnimal.typeEn || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?\\b`, "i");
    if (sideAnimal.typeEn && !typeRe.test(direction?.sideStory?.look || "")) {
      failures.push(`הוגרל ${sideAnimal.typeHe} ("${sideAnimal.typeEn}") והמראה הקבוע לא מזכיר זאת — המאייר לא ידע איזו חיה לצייר`);
    }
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
  // nameHe and placeNamesHe are deliberately Hebrew and are never composed into
  // a prompt — they exist only for the plan the owner reads. Everything else the
  // illustrator sees, including the side story's ending, must be English.
  for (const [k, v] of [["sideStory.look", direction?.sideStory?.look], ["sideStory.ending", direction?.sideStory?.ending], ["sideStory.wants", direction?.sideStory?.wants]]) {
    if (HEBREW_CHARS.test(v || "")) heb.push(k);
  }
  if (heb.length) failures.push(`עברית בשדות שהמאייר קורא: ${heb.join(", ")}`);

  // 6b. the Hebrew place names the plan is printed with. Report-only, and they
  // block anyway: the owner reads the plan in Hebrew, and a missing label would
  // silently put English back in front of her.
  const missingHe = (story?.scenePlan?.places || [])
    .filter(pl => !HEBREW_CHARS.test(direction?.placeNamesHe?.[pl.id] || ""))
    .map(pl => `"${pl.name || pl.id}"`);
  if (missingHe.length) failures.push(`מקומות בלי שם בעברית: ${missingHe.join(", ")}`);

  // 7. characters that do not resolve.
  const castIds = new Set(cast.map(c => c.id));
  const dangling = [];
  dpages.forEach((d, i) => d.characters.forEach(id => { if (!castIds.has(id)) dangling.push(`עמ' ${i} → "${id}"`); }));
  if (dangling.length) failures.push(`דמויות שהבמאי הוסיף ואינן ברשימת הדמויות: ${dangling.join(", ")}`);

  // ── judgement: printed, never blocking ────────────────────────────────────
  const sideHe = direction?.sideStory?.nameHe || direction?.sideStory?.name || "—";
  judgement.push(`דמות סיפור-המשנה: ${sideHe} — ${direction?.sideStory?.look || "—"}`);
  judgement.push(`מה היא רוצה: ${direction?.sideStory?.wants || "—"} · נסגר בעמ' ${resolveOn ?? "—"}: ${direction?.sideStory?.ending || "—"}`);
  judgement.push(`עמודי דמיון: ${imagine.length ? imagine.map(([i]) => `עמ' ${i}`).join(", ") : "—"}`);
  judgement.push(`חיים ברקע בגודל שרואים: ${big.length ? big.map(([i]) => `עמ' ${i}`).join(", ") : "—"}`);
  judgement.push(`סוגי חיי הרקע: ${[...kindGroups.entries()].map(([k, idx]) => `${BACKGROUND_KINDS[k] || k} (${idx.length})`).join(", ") || "—"}`);
  judgement.push(`עמודים בלי חיים ברקע (במכוון): ${dpages.map((d, i) => [i, d]).filter(([, d]) => !d.backgroundLife).map(([i]) => `עמ' ${i}`).join(", ") || "—"}`);

  // Light is a recommendation, so it appears here and nowhere in `failures`.
  const lights = new Map();
  dpages.forEach((d, i) => { if (d.light) { if (!lights.has(d.light)) lights.set(d.light, []); lights.get(d.light).push(i); } });
  const darkPages = dpages.map((d, i) => [i, d]).filter(([, d]) => DARK_LIGHTS.has(d.light)).map(([i]) => i);
  judgement.push(`אור: ${[...lights.entries()].map(([l, idx]) => `${LIGHTS[l] || l} (${idx.length})`).join(", ") || "— לא הוכרז"}`);
  if (lights.size === 1) judgement.push(`המלצה בלבד: כל ${dpages.length} העמודים באותו אור. ספר שעובר דרך ערב, שמים אפורים או חדר חשוך נראה טוב יותר — לא נחסם.`);
  if (darkPages.length) judgement.push(`עמודים כהים לבדיקת בהירות בהדפסה: ${darkPages.map(i => `עמ' ${i}`).join(", ")}`);

  return {
    blocking: failures.length === 0,
    failures,
    judgement,
    counts: {
      pages: dpages.length,
      angles: distinct.size,
      // From the writer's pages, not the director's — same source the combo rule
      // above reads, so the reported number is the one that was counted.
      deeds: new Set(pages.map(p => String(p?.deed || "").toLowerCase()).filter(Boolean)).size,
      objects: objectGroups.length,
      stagings: new Set(dpages.map(d => d.staging).filter(Boolean)).size,
      poses: new Set(dpages.map(d => d.heroPose).filter(Boolean)).size,
      lights: lights.size,
      darkPages,
      backgroundLife: alive.length,
      largeBackgroundLife: big.length,
      backgroundKinds: kindGroups.size,
      // The kinds actually used, for the cross-book memory: server.js records
      // these in varietyDraw so the NEXT book's director is told what this one
      // leaned on. Read from the same groups the cap counted.
      backgroundKindsUsed: [...kindGroups.keys()],
      imagination: imagine.length,
      sideStoryPages: dpages.length - missingSide.length,
      sideStoryEndsOn: resolveOn ?? null,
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
  // Owner ruling 2026-12-08: "names in the plan — in Hebrew only." A place name
  // in the declared plan is English, because the illustrator reads it; so the
  // director declares a Hebrew label for each place, for this report alone. The
  // side story's name is translated the same way — including inside the English
  // prose, where the name is swapped for the Hebrew one so she never reads "Dot".
  // The prose itself stays English: it is the instruction the illustrator gets,
  // and showing it translated would be showing her something we do not send.
  const placeName = (id) =>
    direction?.placeNamesHe?.[id] || places.find(p => p.id === id)?.name || id || "—";
  const sideName = direction?.sideStory?.nameHe || direction?.sideStory?.name || "";
  const he = (s) => {
    const en = String(direction?.sideStory?.name || "").trim();
    if (!s || !en || !direction?.sideStory?.nameHe) return s || "";
    return String(s).split(en).join(direction.sideStory.nameHe);
  };
  const L = [];

  L.push(`תוכנית הבמאי האמנותי — ${story?.title || "—"}`);
  L.push(`דמות סיפור-המשנה: ${sideName || "— חסרה"}`);
  L.push(`  מראה קבוע: ${he(direction?.sideStory?.look) || "— חסר"}`);
  L.push(`  מה היא רוצה: ${he(direction?.sideStory?.wants) || "— חסר"}`);
  L.push(`  הסוף (עמ' ${direction?.sideStory?.resolvedOnPage ?? "—"}): ${he(direction?.sideStory?.ending) || "— חסר"}`);
  L.push("");

  for (let i = 0; i < Math.max(pages.length, dpages.length); i++) {
    const p = pages[i] || {};
    const d = dpages[i] || {};
    const marks = [
      d.imagination ? "★ עמוד דמיון" : "",
      direction?.sideStory?.resolvedOnPage === i ? `★ כאן נסגר סיפור ${sideName}` : "",
    ].filter(Boolean).join("  ");
    // The spot rides on the place line, not on a line of its own: it is where
    // the picture is made, and reading "the courtyard · the table" three rows
    // running is how a repeat announces itself to the eye.
    L.push(`עמ' ${String(i).padStart(2)} | ${placeName(p.place)}${p.spot ? ` · ${p.spot}` : ""}${marks ? `   ${marks}` : ""}`);
    L.push(`   הטקסט (לא משתנה): ${String(p.text || "").trim()}`);
    L.push(`   זווית:   ${ANGLES[d.angle] || d.angle || "— חסרה"}`);
    // The four repetition axes on one line, so the owner can scan the column
    // and see a repeat without reading twelve paragraphs of English prose. The
    // deed is the writer's; the other three are the director's.
    L.push(`   פעולה:   ${DEEDS[String(p.deed || "").toLowerCase()] || p.deed || "— חסרה"}   ·   חפץ: ${d.mainObject || "— חסר"}   ·   העמדה: ${STAGINGS[d.staging] || d.staging || "— חסרה"}   ·   תנוחה: ${POSES[d.heroPose] || d.heroPose || "— חסרה"}   ·   אור: ${LIGHTS[d.light] || d.light || "—"}${DARK_LIGHTS.has(d.light) ? " ⚠ בדיקת בהירות להדפסה" : ""}`);
    L.push(`   הסצנה:   ${he(d.scene) || "— חסרה"}`);
    L.push(`   ידיים:   ${d.hands || "—"}`);
    L.push(`   ברקע:    ${d.backgroundLife ? `${he(d.backgroundLife)}  [${d.backgroundLifeScale === "large" ? "גודל שרואים" : "פרט קטן"}${BACKGROUND_KINDS[d.backgroundLifeKind] ? ` · ${BACKGROUND_KINDS[d.backgroundLifeKind]}` : ""}]` : "— ריק במכוון"}`);
    L.push(`   ${sideName || "סיפור-המשנה"}:  ${he(d.sideStory) || "— חסרה"}`);
    if (d.imagination) L.push(`   הדמיון:  ${he(d.imaginationDetail) || "— חסר"}`);
    L.push(`   בפריים:  ${(d.characters || []).map(castName).join(", ") || "הילד לבדו"}`);
    L.push("");
  }

  if (measurement) {
    L.push(measurement.blocking
      ? `שער הבמאי: עובר — ${measurement.counts.angles} זוויות שונות, ${measurement.counts.deeds} פעולות שונות, ${measurement.counts.objects} חפצים מרכזיים, ${measurement.counts.stagings} העמדות, ${measurement.counts.poses} תנוחות, ${measurement.counts.backgroundLife} עמודים עם חיים ברקע (מהם ${measurement.counts.largeBackgroundLife} בגודל שרואים, ${measurement.counts.backgroundKinds ?? "—"} סוגים), סיפור-משנה ב-${measurement.counts.sideStoryPages} עמודים ונסגר בעמ' ${measurement.counts.sideStoryEndsOn ?? "—"}, ${measurement.counts.imagination} עמודי דמיון`
      : `שער הבמאי: נכשל — ${measurement.failures.length} כשלים:`);
    for (const f of measurement.failures) L.push(`  ✗ ${f}`);
    L.push("");
    for (const j of measurement.judgement) L.push(`  · ${j}`);
  }

  L.push("");
  L.push(`מה התוכנית הזאת לא מוכיחה: הספירות נכונות — כמה זוויות, כמה פעולות, כמה`);
  L.push(`חפצים מרכזיים, כמה העמדות ותנוחות, כמה עמודים עם חיים ברקע ומהם כמה`);
  L.push(`בגודל שרואים, שסיפור-המשנה בכל עמוד ושיש לו סוף, שיש עמוד דמיון. האם זה`);
  L.push(`יפה, האם יש וואו, האם רעיון הדמיון טוב — אף אחד מאלה לא נמדד ולא נחסם.`);
  L.push(`וגם "גודל שרואים" הוא הכרזה של הבמאי: הקוד סופר את ההכרזה ותופס רק סתירה`);
  L.push(`גלויה (הוכרז "גדול" ומדובר בחילזון). האם זה באמת ייראה בהדפסה — זה נמדד`);
  L.push(`רק על הגיליון, בעין.`);
  L.push(``);
  L.push(`ובמיוחד: שתי הכרזות שונות אינן שתי תמונות שונות. הספירות למעלה מוכיחות`);
  L.push(`שהבמאי אמר דברים שונים, לא שהמאייר צייר דברים שונים. מה שבאמת יצא נמדד`);
  L.push(`אחרי האיורים, בהשוואה החזותית שעל הגיליון — והיא מסמנת זוגות לעין, לא חוסמת.`);
  return L.join("\n");
}
