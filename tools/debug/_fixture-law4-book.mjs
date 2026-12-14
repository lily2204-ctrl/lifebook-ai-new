// The clean law-4 book, shared by every law-4 gate test. No model call, no DB.
//
// It lives in one file on purpose. Each of these tests works the same way — take
// a book that passes everything, break ONE thing, and assert that the one thing
// is reported — and that only means anything if the starting book really does
// pass everything. Two copies of a 12-page fixture means the next declared field
// gets added to one of them, and from then on half the "fires" tests are passing
// on the fixture's own failure instead of on the thing they claim to test.
//
// Every test that uses this asserts the baseline is clean before anything else.
import { parsePagePlan, parseCoverPlan, SITUATIONS, COVER_ANGLES } from "../../law4.js";

export const PLACES = ["kitchen", "garden", "street", "classroom"];
export const SIT = Object.keys(SITUATIONS);
export const DEED = ["discovering", "running", "showing", "hiding", "startled", "laughing",
                     "making", "drawing", "waiting", "searching", "climbing", "giving"];
// The cover's angle for the fixture. Taken from the list rather than typed, so a
// renamed angle cannot leave the fixture pointing at a string that no longer
// exists — it would be caught here, in the baseline, instead of inside one
// assertion.
export const COVER_ANGLE = Object.keys(COVER_ANGLES)[0];
export const COVER_FROM = 2;

// The exact point inside each place. Deliberately NOT twelve distinct spots —
// a fixture with no group of two could not show that the cap is "more than two"
// rather than "two or more", and that is the half of a cap that is usually
// wrong. Two groups sit at exactly the cap and must PASS:
//   · pages 3 and 4 share "the gate" in the garden                → 2 pictures
//   · page 2 is alone at "the back door step", and COVER_FROM is
//     2, so the cover stands there too                            → 2 pictures
// The second of those is the only place in any fixture where the cover's own
// contribution to the count is live.
//
// One more thing the spot list has to avoid, learned by tripping it: comparison
// is by word containment, so "the door" and "the back door step" are ONE spot —
// {door} is a subset of {back, door, step}. The classroom's "the door" and the
// kitchen's "the back door step" are only kept apart here because they are in
// different places. A test that drops "the door" into the kitchen merges it with
// the cover's group and gets three pictures it did not ask for. That is the
// containment rule behaving exactly as designed, not a bug — but it means a new
// spot must not be a word-subset of another spot in the SAME place.
//
// Which pages share a spot is NOT free: the cover-gate suite moves the cover
// onto pages 0 and 7 to prove that a legal page index is accepted, and a cover
// landing on a pair would push that pair to three and fail a test about
// something else entirely. The pair therefore sits on 3 and 4, which no suite
// points a cover at. It first sat on 0 and 1 and did exactly that — which is
// itself the evidence that the cover really is counted.
export const SPOT = [
  "the window sill", "the table", "the back door step",   // kitchen
  "the gate", "the gate", "the washing line",             // garden
  "the bus stop", "the kerb", "the postbox",              // street
  "the blackboard", "the reading corner", "the door",     // classroom
];

// A book that breaks nothing in law 4 — four places, no run over three, a
// counted cast of two with one met in the story, four situations, a wow page, a
// humour page, a warmth page, a declared plot, twelve distinct deeds, and a
// cover that names its page and its camera.
export const base = () => ({
  coverMoment: `The hero holds up a wide sheet of paper in the garden while the cat watches from the step.`,
  coverFromPage: COVER_FROM,
  coverAngle: COVER_ANGLE,
  scenePlan: {
    places: PLACES.map(p => ({ id: p, name: p, look: `what ${p} looks like` })),
    cast: [
      { id: "mum", nameInStory: "Mum", look: "a tall woman in a grey cardigan", role: "helps" },
      { id: "ron", nameInStory: "Ron", look: "an older boy in a striped jumper", role: "gets in the way", metInStory: true },
    ],
    plot: { goal: "g", obstacle: "o", twist: "t", ending: "e" },
  },
  pages: Array.from({ length: 12 }, (_, i) => ({
    // Places change every three pages: longest run is 3, the cap exactly.
    place: PLACES[Math.floor(i / 3)],
    spot: SPOT[i],
    sceneChange: `something different on page ${i}`,
    situation: SIT[i % SIT.length],
    deed: DEED[i],
    // Mum on even pages, Ron on odd. Both must be NAMED in the text of the page
    // they are declared on, or the prose check fires.
    characters: i % 2 ? ["ron"] : ["mum"],
    text: i % 2 ? `Ron said something on page ${i}.` : `Mum said something on page ${i}.`,
    wow: i === 2,
    humour: i === 5,
    warmth: i === 9,
    imagePrompt: i === 2 ? "Wide establishing shot, the valley opens below." : "Medium shot, something happens.",
  })),
});

// Mutate, then push the result through the SAME DOORS the engine uses —
// parsePagePlan for the pages and parseCoverPlan for the cover — so the
// lower-casing, the trimming and the strict number reading are exercised and
// not bypassed.
//
// Going through the doors is not a convenience, it is what makes the test
// measure the live arrangement. measureLaw4 demands a real integer page and a
// lower-case angle; nothing in the engine hands it those directly. parseCoverPlan
// does, in parseStoryResponse. A fixture that wrote the fields straight onto the
// story would be testing a shape the engine never produces, and the first thing
// it got wrong was a model answering "7" instead of 7 — which the engine accepts
// and the bypassed fixture rejected.
export const buildBook = (mutate = () => {}) => {
  const story = base();
  mutate(story);
  story.pages = story.pages.map(p => ({ ...p, ...parsePagePlan(p) }));
  return { ...story, ...parseCoverPlan(story) };
};
