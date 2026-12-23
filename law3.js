// ─────────────────────────── Law 3 — writing quality ─────────────────────────
// LIFEBOOK_SPEC.md §1ב. ONE source of truth, imported by both server.js (the
// live pipeline) and tools/writing-experiment.cjs (the harness the owner chose
// the configuration with). That is the whole point of this file: a rule proved
// in an experiment and then re-typed into production is a rule that drifts. If
// the harness and the live book can disagree about what law 3 says, the
// experiment measured something the customer never gets.
//
// Nothing here calls an API or costs money — it is deterministic text and
// deterministic measurement.
//
// SCOPE — Hebrew. The instruction block is written in Hebrew and every checker
// below reads Hebrew. An English book gets the same rules (the model reads the
// Hebrew instruction fine) but NONE of the measurement: see §1ב in the spec.
// This is why the English option is off in the wizard.

// ───────────────────────────── law 3 measurement ─────────────────────────────
// Deterministic, free, and run on every arm identically. This is the blocking
// checker from law 3 as well as the scoreboard — same code, so a book can never
// pass the gate and fail the report.

// Requirement 2 — emotion labels. Two families: the ב+noun adverbial that the
// model reaches for ("בהתרגשות"), and the naming verbs and adjectives.
const EMOTION_ADVERBS = [
  'שמחה','התרגשות','התלהבות','עצב','פחד','כעס','גאווה','סקרנות','דאגה','הפתעה',
  'חרדה','אושר','שלווה','נחת','געגוע','התפעלות','הקלה','ציפייה','ייאוש','ביטחון',
  'היסוס','תדהמה','בהלה','רוגז','מבוכה','גועל','קנאה','נחישות','עצבנות','התפעמות',
];
const EMOTION_WORDS = [
  'הרגיש','הרגישה','הרגישו','הרגשתי','מרגיש','מרגישה','תחושה','תחושות','רגש','רגשות',
  'שמח','שמחה','שמחים','שמחות','עצוב','עצובה','עצובים','מפוחד','מפוחדת','נרגש','נרגשת','נרגשים',
  'מתרגש','מתרגשת','גאה','גאים','מאושר','מאושרת','מאושרים','מודאג','מודאגת','סקרן','סקרנית',
  'נלהב','נלהבת','המום','המומה','מבוהל','מבוהלת','כועס','כועסת','מבולבל','מבולבלת',
  'מתוח','מתוחה','רגוע','רגועה','עליז','עליזה','נבהל','נבהלה','התרגש','התרגשה','שמחו','נהנה','נהנתה',
];
// Requirement 4 — narrator exclamations. Caught by shape, not by a word list:
// a ! or a ? in NARRATION (outside quotes) is the narrator addressing the
// reader. Plus the stock openers that appear even without the punctuation.
const NARRATOR_PHRASES = [
  'מה כיף','איזה כיף','כמה כיף','מה מחכה','מי יודע','מה יקרה','איזה יום','כמה נפלא',
  'ומה עכשיו','ואולי','מי היה מאמין','כמה מרגש','איזו הפתעה','הרפתקה מחכה',
];

const QUOTE_SPAN = /[״"'„]([^״"'”]{0,200})[״"'”]|«[^»]{0,200}»/g;

function stripDialogue(t) {
  return String(t || '').replace(QUOTE_SPAN, ' ');
}

function findEmotionLabels(text) {
  const hits = [];
  const t = String(text || '');
  for (const n of EMOTION_ADVERBS) {
    // NOT \b — JavaScript defines \b on ASCII word characters, so a Hebrew
    // letter counts as a non-word character and \bבשמחה\b never matches.
    // Measured: with \b this loop found 0 of the 4 adverbials in the test book
    // ("בשמחה" twice, "בהתלהבות", "ובסקרנות") and reported the story clean.
    // The optional ו/כ/ש prefix is what catches "ובסקרנות".
    const re = new RegExp(`(?<![א-ת])[ושכמ]?ב${n}(?![א-ת])`, 'g');
    let m; while ((m = re.exec(t))) hits.push(m[0]);
  }
  for (const w of EMOTION_WORDS) {
    const re = new RegExp(`(?<![א-ת])${w}(?![א-ת])`, 'g');
    let m; while ((m = re.exec(t))) hits.push(m[0]);
  }
  return hits;
}

function findNarratorCalls(text) {
  const hits = [];
  const narration = stripDialogue(text);
  // A ! or ? left in narration belongs to the narrator, not to a character.
  const marks = narration.match(/[!?]/g);
  if (marks) hits.push(...marks.map(m => `narration "${m}"`));
  for (const p of NARRATOR_PHRASES) {
    if (String(text || '').includes(p)) hits.push(p);
  }
  return hits;
}

// Requirement 5 — past tense. Hebrew present-tense participles are the tell:
// a bare בינוני form (הולך, רואה) in narration. Checked on narration only,
// because a character may legitimately speak in the present.
// Every form here has a DIFFERENT past tense (הולך/הלך, רואה/ראה, עומד/עמד),
// so finding one in narration is decisive.
const PRESENT_TENSE = /(?<![א-ת])(?:הולך|הולכת|רואה|רואים|אומר|אומרת|יושב|יושבת|עומד|עומדת|מסתכל|מסתכלת|צוחק|צוחקת|מחייך|מחייכת|שומע|שומעת|נושם|נושמת|מחזיק|מחזיקה|נותן|נותנת|לוקח|לוקחת)(?![א-ת])/g;

// Undecidable by pattern, so reported and never counted as a failure. Measured
// 2026-12-03: these two were the ONLY blocking failure left in four of the
// eight experiment arms — the gate was rejecting good books on a false
// positive. "רץ" is the past masculine of לרוץ AND its participle, the same
// three letters. "רצה" is the past feminine of לרוץ, or the past of לרצות; the
// participle of לרצות is "רוצה", with a vav, so "רצה" is never present tense.
const AMBIGUOUS_TENSE = /(?<![א-ת])(?:רץ|רצה)(?![א-ת])/g;

function findPresentTense(text) {
  return stripDialogue(text).match(PRESENT_TENSE) || [];
}
function findAmbiguousTense(text) {
  return stripDialogue(text).match(AMBIGUOUS_TENSE) || [];
}

// Requirement 3 — repetition. Three separate failures, measured separately:
// the same opening word twice, the same two-word sentence frame twice, and the
// child's name in every page.
function measureRepetition(pages, childName) {
  const openings = pages.map(p => (String(p.text || '').trim().split(/\s+/)[0] || ''));
  const dupOpenings = openings.filter((w, i) => w && openings.indexOf(w) !== i);
  const frames = pages.map(p => String(p.text || '').trim().split(/\s+/).slice(0, 2).join(' '));
  const dupFrames = frames.filter((f, i) => f && frames.indexOf(f) !== i);
  const nameRe = new RegExp(`(?<![א-ת])${childName}(?![א-ת])`, 'g');
  const nameCounts = pages.map(p => (String(p.text || '').match(nameRe) || []).length);
  const pagesWithName = nameCounts.filter(c => c > 0).length;
  return {
    dupOpenings: [...new Set(dupOpenings)],
    dupFrames:   [...new Set(dupFrames)],
    pagesWithName,
    nameTotal: nameCounts.reduce((a, b) => a + b, 0),
  };
}

// ── Requirement 9 — gender agreement ────────────────────────────────────────
// Honest about its own limits by construction. Hebrew gender agreement cannot
// be settled without a morphological analyser, so this checker reports THREE
// numbers, not one: mismatches found, forms actually tested, and forms that
// looked gendered but could not be classified. A clean run therefore reads
// "no mismatch among 240 tested forms, 31 unclassified" and never "0 errors".

// Closed-class and highly reliable: pronouns and possessives.
// "את" is deliberately ABSENT. It is both the feminine 2nd-person pronoun and
// the accusative particle, and the two cannot be told apart by pattern:
// measured on the test book, all 5 reported "mismatches" were the particle
// ("החזיק את חוט העפיפון", "לקח את זהבי") — a 100% false-positive rate. It is
// counted separately below as something for a human eye, never as a verdict.
const PRONOUNS = { m: ['הוא', 'אתה', 'שלו', 'אותו', 'לו', 'איתו', 'בו', 'ממנו', 'עליו'],
                   f: ['היא', 'שלה', 'אותה', 'לה', 'איתה', 'בה', 'ממנה', 'עליה'] };
// Kept apart because a pronoun cannot be judged without its antecedent, and
// Hebrew marks gender on inanimate nouns too.
const THIRD_PERSON = new Set(['הוא','שלו','אותו','לו','איתו','בו','ממנו','עליו',
                              'היא','שלה','אותה','לה','איתה','בה','ממנה','עליה']);
const SECOND_PERSON = new Set(['אתה', 'את']);

// The accusative particle is almost always followed by something definite: a
// ה-prefixed noun, a proper name, or a possessive. What is left over is the
// ambiguous remainder, reported for a human to read.
function countAmbiguousAt(text, childName) {
  const out = [];
  const re = /(?<![א-ת])את(?![א-ת])\s+(\S+)/g;
  let m;
  while ((m = re.exec(text))) {
    const next = m[1].replace(/^["״'„]|[.,;:!?"״'”]+$/g, '');
    const definite = /^[ה]/.test(next) || /^כל\b/.test(next) || next.startsWith(childName) || /[ווי]$/.test(next);
    if (!definite) out.push(`את ${next}`);
  }
  return out;
}

// Open-class, so this is a sample and the report says so. Masculine form first.
// 3rd-person past, participles, adjectives, and 2nd-person imperatives — the
// four places the child's gender actually surfaces in a storybook.
const PAIRS = [
  ['הלך','הלכה'],['ישב','ישבה'],['עמד','עמדה'],['רץ','רצה'],['קפץ','קפצה'],['צחק','צחקה'],
  ['חייך','חייכה'],['אמר','אמרה'],['שאל','שאלה'],['ענה','ענתה'],['לחש','לחשה'],['קרא','קראה'],
  ['ראה','ראתה'],['שמע','שמעה'],['מצא','מצאה'],['לקח','לקחה'],['נתן','נתנה'],['החזיק','החזיקה'],
  ['פתח','פתחה'],['סגר','סגרה'],['הביט','הביטה'],['נשם','נשמה'],['כרע','כרעה'],['הרים','הרימה'],
  ['הוריד','הורידה'],['בדק','בדקה'],['חיפש','חיפשה'],['הגיע','הגיעה'],['חזר','חזרה'],['יצא','יצאה'],
  ['נכנס','נכנסה'],['עלה','עלתה'],['ירד','ירדה'],['נעמד','נעמדה'],['התיישב','התיישבה'],
  ['התקרב','התקרבה'],['הושיט','הושיטה'],['ליטף','ליטפה'],['אסף','אספה'],['בנה','בנתה'],
  ['ידע','ידעה'],['חשב','חשבה'],['רצה','רצתה'],['יכול','יכולה'],['צריך','צריכה'],['אוהב','אוהבת'],
  ['הולך','הולכת'],['רואה','רואה'],['עייף','עייפה'],['גדול','גדולה'],['קטן','קטנה'],['בטוח','בטוחה'],
  ['מוכן','מוכנה'],['מפחד','מפחדת'],['זהיר','זהירה'],['ער','ערה'],['לבד','לבד'],
  ['בוא','בואי'],['תראה','תראי'],['תסתכל','תסתכלי'],['שב','שבי'],['קח','קחי'],['תן','תני'],
  ['הייתי','הייתי'],
];
const FORM_GENDER = new Map();
for (const [m, f] of PAIRS) {
  if (m !== f) { FORM_GENDER.set(m, 'm'); FORM_GENDER.set(f, 'f'); }
}
for (const g of ['m', 'f']) PRONOUNS[g].forEach(w => FORM_GENDER.set(w, g));

// Words that LOOK gendered but are not in the table — the coverage gap, counted
// so it can be reported instead of hidden. A Hebrew verb or adjective ending in
// ה/ת is the shape that carries feminine marking.
const LOOKS_GENDERED = /(?<![א-ת])[א-ת]{3,}(?:ה|ת)(?![א-ת])/g;

function measureGender(pages, childGender, childName) {
  const want = /^(בת|girl|female|נקבה)$/i.test(String(childGender || '')) ? 'f' : 'm';
  const other = want === 'm' ? 'f' : 'm';
  const mismatches = [];   // blocking — only the cases that cannot be anything else
  const review = [];       // for a human eye — reported, never a verdict
  let tested = 0;
  const unclassified = new Set();
  const ambiguousAt = [];

  pages.forEach((p, i) => {
    const text = String(p.text || '');
    // Tokenise keeping order, so "adjacent to the name" can be decided by
    // position rather than by a character window (which crosses clause and
    // speaker boundaries and produced false positives).
    //
    // Adjacency is computed PER SENTENCE, not per page. Measured 2026-12-03 on
    // the four-age verification: both blocking failures in the whole run were
    // this bug, and both were a feminine word ending one sentence immediately
    // before "איתן" opening the next — "אמא נתנה להם עוגייה **גדולה**. |
    // **איתן** שבר אותה", and "...**אמרה**. | **איתן** הוציא כף עץ". The
    // adjacent word belonged to עוגייה and to אמא; the gate was rejecting two
    // correct books on a sentence boundary it could not see.
    const tokens = [];
    const starts = [];               // first token index of each sentence
    for (const s of splitSentences(text)) {
      starts.push(tokens.length);
      tokens.push(...(s.match(/(?<![א-ת])[א-ת]+(?![א-ת])/g) || []));
    }
    const sentenceOf = (j) => { let k = 0; while (k + 1 < starts.length && starts[k + 1] <= j) k++; return k; };
    const nameAt = tokens.map((t, j) => (t === childName ? j : -1)).filter(j => j >= 0);

    tokens.forEach((tok, j) => {
      const g = FORM_GENDER.get(tok);
      if (!g) return;
      tested++;
      if (g !== other) return;

      const sameSentence = (k) => sentenceOf(k) === sentenceOf(j);
      const adjacentToName = nameAt.some(k => Math.abs(k - j) === 1 && sameSentence(k));
      const nearName = nameAt.some(k => Math.abs(k - j) <= 5);
      // Adjacency alone is not subjecthood — owner ruling 2026-12-06.
      //
      // "כשהשמש ירדה, איתן משך בחוט" was rejected as a blocking error in a
      // boy's book. The feminine verb touches the name, but its subject is
      // השמש, one token the other way; Hebrew marks gender on every inanimate
      // noun, so a feminine verb beside a feminine noun is correct writing.
      // The rule is therefore: block only where the child is CERTAINLY the
      // subject, and send everything else to the human eye.
      //
      // Certain means one of exactly two shapes:
      //   SV — the name immediately precedes the verb ("איתן הלכה"). Excluded
      //        when the name is a possessor rather than a subject: in
      //        "אמא של איתן אמרה" the name touches the verb but אמא owns it,
      //        which is the same false positive wearing a different hat.
      //   VS — the verb OPENS the sentence and the name immediately follows
      //        ("הלכה איתן לגן"). Nothing precedes it, so no other noun can
      //        claim it.
      // Anything else adjacent is reported with the competing word named, so
      // the report says why it was not blocked instead of going quiet.
      const nameBefore = nameAt.includes(j - 1) && sameSentence(j - 1);
      const nameAfter  = nameAt.includes(j + 1) && sameSentence(j + 1);
      const isPossessive = tokens[j - 2] === 'של';
      const sentenceInitial = starts.includes(j);
      const childIsSubject = (nameBefore && !isPossessive) || (nameAfter && sentenceInitial);
      const competitor = nameAfter ? tokens[j - 1] : (isPossessive ? tokens[j - 3] : null);
      const isPronoun = THIRD_PERSON.has(tok) || SECOND_PERSON.has(tok);
      const firstPerson = j > 0 && tokens[j - 1] === 'אני';
      const label = `עמ' ${i}: "${tok}" (${other === 'f' ? 'נקבה' : 'זכר'}) — הילד/ה ${want === 'f' ? 'בת' : 'בן'}`;

      if (adjacentToName && !isPronoun && childIsSubject) {
        // "נויה הלך" — a verb or adjective whose subject can only be the
        // child's own name. This one is blocking.
        mismatches.push(label);
      } else if (adjacentToName && !isPronoun) {
        // Touching the name, but another word can own it. Not a verdict.
        review.push(`${label} — צמוד לשם, אבל הנושא יכול להיות "${competitor}"`);
      } else if (isPronoun) {
        // A 3rd-person pronoun needs an antecedent to be judged, and Hebrew
        // gives every inanimate noun a gender: in a boy's book "השלולית ...
        // עליה" is correct Hebrew, not an error. Measured on the probe arm, the
        // single reported mismatch was exactly this ("עליה", page 10) — the
        // same ambiguity class as the accusative "את" already demoted above.
        // 2nd person is no better: "אתה" may address the father, not the girl.
        review.push(`${label} — כינוי, תלוי במה שהוא מחליף`);
      } else if (firstPerson) {
        // "אני יכולה" — right or wrong depending on who is speaking, and the
        // speaker is not recoverable from the text.
        review.push(`${label} — דיבור בגוף ראשון, תלוי בדובר`);
      } else if (nearName) {
        review.push(`${label} — ליד השם אך לא צמוד (ייתכן שהנושא דמות אחרת)`);
      }
    });

    (text.match(LOOKS_GENDERED) || []).forEach(w => { if (!FORM_GENDER.has(w)) unclassified.add(w); });
    countAmbiguousAt(text, childName).forEach(x => ambiguousAt.push(`עמ' ${i}: "${x}"`));
  });

  return { want, mismatches, review, tested, unclassified: [...unclassified], ambiguousAt };
}

// Secondary characters: a character referred to as "הוא" on one page and "היא"
// on another is the inconsistency law 3 names. Measured as a flag, because
// attaching a pronoun to a referent needs a parser we do not have.
function measurePronounMix(pages) {
  const m = pages.filter(p => /(?<![א-ת])הוא(?![א-ת])/.test(p.text || '')).length;
  const f = pages.filter(p => /(?<![א-ת])היא(?![א-ת])/.test(p.text || '')).length;
  return { pagesWithHu: m, pagesWithHi: f };
}

// The framing gate, blocking from 2026-12-03 in the writing stage.
const FRAMINGS = ['wide establishing shot', 'full-body shot', 'medium shot', 'close-up'];
function measureFraming(pages) {
  const counts = {};
  FRAMINGS.forEach(f => counts[f] = 0);
  const missing = [];
  pages.forEach((p, i) => {
    const t = String(p.imagePrompt || '').toLowerCase();
    const f = FRAMINGS.find(x => t.startsWith(x));
    if (f) counts[f]++; else missing.push(i);
  });
  const reasons = [];
  if (missing.length) reasons.push(`${missing.length} imagePrompt(s) do not open with a framing — pages ${missing.join(', ')}`);
  if (counts['wide establishing shot'] < 3) reasons.push(`${counts['wide establishing shot']} wide shots (min 3)`);
  if (counts['full-body shot'] < 3) reasons.push(`${counts['full-body shot']} full-body shots (min 3)`);
  if (counts['close-up'] > 2) reasons.push(`${counts['close-up']} close-ups (max 2)`);
  return { counts, reasons, pass: reasons.length === 0 };
}

// Word-overlap between neighbouring pages, the "two pages are the same scene"
// defect that produced pages 4 and 5 at 73%.
function worstSceneOverlap(pages) {
  const words = pages.map(p => new Set(String(p.imagePrompt || '').toLowerCase().match(/\b[a-z]{4,}\b/g) || []));
  let worst = 0, where = null;
  for (let i = 0; i < words.length; i++) {
    for (let j = i + 1; j < words.length; j++) {
      const inter = [...words[i]].filter(w => words[j].has(w)).length;
      const union = new Set([...words[i], ...words[j]]).size || 1;
      const score = inter / union;
      if (score > worst) { worst = score; where = [i, j]; }
    }
  }
  return { worst, where };
}

// Owner ruling 2026-12-03 — page length is a function of the child's age.
function wordRange(age) {
  const a = parseInt(age, 10) || 4;
  if (a <= 3) return [15, 30];
  if (a <= 5) return [25, 45];
  return [40, 70];
}

// Requirement 10, automatic part. Sentence length is a MEASUREMENT — it counts
// words between terminators and is as reliable as the punctuation. Hard words
// are a LIST, which is a different kind of thing, and the report says so: a
// curated list of literary Hebrew that turns up in this kind of story cannot be
// complete, so "0 hard words" means "none of the ones I know", never "easy".
// Owner ruling 2026-12-03: three levels, not one list. One flat list produced a
// count of 15-16 "hard" words in the age-6 and age-8 texts, which overstated the
// problem — "מגש" and "סנטר" are not literary Hebrew to an eight-year-old, and
// she had already ruled that 6-8 may carry a richer vocabulary. A single list
// cannot express that, so the level is part of the datum.
const HARD_LEVELS = {
  // Rare or literary at EVERY age in this product (3-8). Always replaced.
  any: [
    'רידד','רידדה','רידדו','לרדד',
    'חותכן','חותכנים','השחים','השחימה','השחימו','הזהיב','הזהיבה','הזהיבו',
    'גבעול','גבעולים','גבעולי','התרופף','התרופפה','התרופפו','ניתר','ניתרה','ניתרו',
    'חרטום','חרטומו','חרטומה','צמרת','צמרות','שיטח','שיטחה','שיטחו',
    'חוד','חודו','חודים','מחודד','מחודדים','זקף','זקפה','חילץ','חילצה',
    'הידק','הידקה','נעץ','ננעץ','התקפל','התקפלו','משב','משבי','רשרוש',
    'לולאה','קוצני','אבקת',
  ],
  // Owner ruling 2026-12-03: these do NOT block. The hard sense is real, but the
  // checker cannot see which sense is on the page — "קרצה עוגיות" is literary
  // and "זהבי קרץ לו" is a word a four-year-old owns. They go to the editor with
  // an instruction to judge the sense in context and replace only the hard one.
  ambiguous: [
    'קרץ','קרצה','קרצו','לקרוץ','טפח','טפחה','נטה','נטו','רחש','שולי','שוליים',
  ],
  // Fine from 6, too much at 3-5.
  to5: [
    'גליל','גלילים','סליל','סלילים','מערוך','שרפרף','מגש','מגשים','תבנית','תבניות',
    'סנטר','קרסול','סוליה','סוליית','כפתו','כפותיו','כפותיה','חוטם','חוטמו','זנבו','זנבה',
    'דהר','דהרה','נשף','נשפה','רשרש','התכרבל','התכרבלה',
    'נחלש','נחלשה','ניצנץ','נצנצו','צנח','צנחה','נגרר','נגררה','ניתק',
  ],
  // Fine from 4, too much for a two or three year old.
  to3: [
    'ענף','ענפים','שיח','שיחים','קוץ','קוצים','מרפק','מרפקו','עשב','רשת',
    'רחרח','רחרחה','ריחרח',   // owner ruling 2026-12-03: moved down from level ב
  ],
};

// Removed from the list entirely on the same reading, because they were wrong:
// דגדג, ליקק, התעטש, פרק. A three-year-old uses "דגדג" and "ליקק" daily; they
// were flagged in the age-2 and age-4 texts and that flag was my error, not the
// writer's. A checker that cries wolf on a toddler's own vocabulary teaches the
// editor to replace good Hebrew with worse.
const HARD_SET = new Set([...HARD_LEVELS.any, ...HARD_LEVELS.to5, ...HARD_LEVELS.to3,
                          ...HARD_LEVELS.ambiguous]);
const HARD_BY_LEVEL = new Map([
  ...HARD_LEVELS.any.map(w => [w, 'כל גיל']),
  ...HARD_LEVELS.to5.map(w => [w, 'עד 5']),
  ...HARD_LEVELS.to3.map(w => [w, 'עד 3']),
  ...HARD_LEVELS.ambiguous.map(w => [w, 'דו-משמעית']),
]);
function hardAtAge(w, age) {
  const lvl = HARD_BY_LEVEL.get(w);
  if (!lvl) return false;
  const a = Number(age) || 4;
  return lvl === 'כל גיל' || lvl === 'דו-משמעית'
      || (lvl === 'עד 5' && a <= 5) || (lvl === 'עד 3' && a <= 3);
}
const isAmbiguousHard = (w) => HARD_BY_LEVEL.get(w) === 'דו-משמעית';

// Requirement 13 — owner ruling 2026-12-03. Sound words only if every Hebrew
// child knows them. "קראק" and "קראנץ'" read as English in Hebrew letters; the
// age-2 text produced "קראק." as a one-word page beat, which is exactly the
// case this catches.
const ALLOWED_SOUNDS = new Set([
  'בום','טיק','טק','טיקטק','טיק-טק','נם','נםנם','נם-נם','הופ','אופס',
  'אוי','אוף','אה','או','הו','הידד','שש','שששש','טס','דפוק',
]);
// Suppresses one known false-positive class, nothing more: ordinary one-word
// lines of dialogue, which are shaped exactly like a one-word sound beat.
// Measured 2026-12-03 — the age-2 text's "כן." was flagged as a sound word.
// This is not lexical knowledge; it is a short deny-list for a known collision.
const COMMON_ONE_WORD = new Set([
  'כן','לא','בוא','בואי','בואו','תראה','תראי','תראו','תודה','שלום',
  'אולי','רגע','הנה','עכשיו','בסדר','יאללה','היי','מה','למה','איפה',
  'אני','אתה','את','גם','עוד','די','טוב','נכון','סליחה','שלי',
]);
// A heuristic, and it says so. There is no Hebrew lexicon in this tool, so a
// "sound word" is identified by shape: a transliteration marker (geresh or a
// Latin letter), a reduplicated hyphen form, a stretched letter, or a one-word
// utterance standing alone as a sentence. The last rule has real false
// positives — a one-word line of dialogue ("בסדר.") looks identical — so this
// check NEVER blocks; it is handed to the editor and reported by name.
function findSoundWords(pages, childName) {
  const found = [];
  pages.forEach((p, i) => {
    const text = String(p.text || '');
    const flag = (w, why) => {
      const bare = w.replace(/[^א-ת'׳A-Za-z-]/g, '');
      if (!bare || bare === childName) return;
      if (ALLOWED_SOUNDS.has(bare)) return;
      found.push({ i, w: bare, why });
    };
    (text.match(/[א-ת]*['׳][א-ת]*|[A-Za-z]+/g) || []).forEach(w => flag(w, 'סימן תעתיק'));
    (text.match(/(?<![א-ת])([א-ת]{1,3})-\1(?![א-ת])/g) || []).forEach(w => flag(w, 'הכפלה'));
    (text.match(/(?<![א-ת])[א-ת]*([א-ת])\1\1[א-ת]*(?![א-ת])/g) || []).forEach(w => flag(w, 'אות מתוחה'));
    for (const s of splitSentences(text)) {
      const bare = s.replace(/[^א-ת\s'׳-]/g, '').trim();
      if (/^[א-ת'׳-]{2,7}$/.test(bare) && !COMMON_ONE_WORD.has(bare)) flag(bare, 'מילה בודדת כמשפט');
    }
  });
  return found;
}

// A list of base forms misses every prefixed one. Measured 2026-12-03 on one
// real sentence from arm מ: "נויה רידדה את הבצק **וקרצה** כוכבים **בחותכן**" —
// the checker caught רידדה and sailed past the other two, because ו־ and ב־ are
// glued on in Hebrew. So one leading particle is stripped and retried. This can
// in principle fire on an innocent word whose tail happens to be a hard form;
// acceptable, because this check only ever reports and never blocks.
function isHard(w, age) {
  if (hardAtAge(w, age)) return w;
  const stem = w.length > 3 && /^[והבלכמש]/.test(w) ? w.slice(1) : null;
  if (stem && hardAtAge(stem, age)) return stem;
  return null;
}

// The terminator may sit INSIDE the closing quote. Measured 2026-12-10 in the
// editor experiment: both arms came back with `...יבוא." אמא שמה את התפוחים`,
// the splitter saw `"` before the space instead of `.`, glued the two sentences
// into one 15-word sentence, and law3Failures:771 BLOCKED on it. Neither was a
// long sentence. The source book passed only because its writer happened to put
// a comma inside the quote (`יבוא," היא אמרה`) and the period outside.
//
// So one optional closing mark is allowed between the terminator and the space.
// The residual risk runs the permissive way — `"גדול." היא צעקה` is an
// attribution and arguably one sentence, and is now counted as two, i.e. two
// short sentences instead of one longer one. That direction is the right one to
// err in: a count that blocks must only block on certainty.
function splitSentences(text) {
  return String(text || '')
    .split(/(?<=[.!?…]["'״”’»)\]]?)\s+|\n+/)
    .map(s => s.replace(/^[״"'“„\s]+|[״"'”\s]+$/g, '').trim())
    .filter(s => s.length > 1);
}

// ── requirement 12: a pronoun must not reach across another character ───────
// Owner ruling 2026-12-07, with the failing line quoted from arm א of the law-4
// test books: "אמא פתחה את הסל. הוא שם בפנים את המלפפון" — forbidden. When
// another character acted in the previous sentence, the next sentence returns to
// the child's NAME.
//
// Note what this rule is NOT about: grammatical ambiguity. In that very line
// אמא is feminine and הוא is masculine, so no Hebrew speaker could mis-assign
// it. The rule is about a three-year-old listener, who has to carry a subject
// across a full stop and past somebody else to get there.
//
// But gender DOES decide one thing — whether the pronoun can be the child at
// all, and therefore whether the rule is even in play. (Added 2026-12-07 after a
// real false positive, see below.) The failure is "the text returns to the child
// by pronoun instead of by name". If the pronoun's grammatical gender does not
// match the child's, it CANNOT be the child, so there is nothing to return to:
// the sentence is simply still talking about the character who just acted, which
// is correct writing. For a masculine hero, "היא" is never him.
// The line that proved it, from the music test book: "ליד הדלת ישבה מיה. היא
// דפקה במקל..." — נועם is a boy, "היא" is מיה continuing to act, and the gate
// blocked a correct book. Blocking that is not strictness, it is a bug.
// This is certainty, not a heuristic, which is the only reason it may silence a
// blocking gate: Hebrew third-person singular pronouns are gendered absolutely.
//
// Why this can block, when so much else here cannot. It reads prose, but it
// reads it the one safe way this project has established: an exact search for a
// name the WRITER ITSELF DECLARED in the law-4 cast. It does not parse, infer a
// subject, or guess who is present. Three conditions, all of them patterns:
//   1. the sentence's first word is a bare הוא / היא;
//   2. the sentence before it contains a declared character's nameInStory;
//   3. and that sentence does NOT contain the child's name.
// Condition 3 is what keeps "נועם לקח את הדובי. הוא שם אותו בסל" legal — the
// child is right there in the same sentence, so the pronoun reaches back to a
// name and not across one.
//
// Honest shape of the errors it can make:
//  · MISSES a sentence whose subject is another character introduced only by a
//    pronoun ("היא פתחה את הסל. הוא שם..."), because no declared name appears.
//  · MISSES a pronoun in a non-initial position; only subject position is read.
//  · Can FLAG "הוא ראה את אמא. הוא חייך", where both pronouns are the child.
//    That chain is the thing the rule exists to stop, so it is reported as a
//    find rather than excused — but it is the one case where a human could
//    reasonably disagree, and it is named here so nobody has to rediscover it.
// A miss is a book that passes and should not have; it costs the owner's eye.
// Over-blocking costs a rewrite on a correct book, which is why condition 3
// exists and why the rule stays in subject position only.
//
// Without a declared cast — a template book, or any story written before law 4 —
// the check CANNOT RUN. It then reports that it did not run, and blocks nothing.
// Silence and "passed" must never look the same.
const LEADING_PRONOUN = /^(?:הוא|היא)(?![א-ת])/;

// Strict, and deliberately NOT measureGender's `want`, which defaults to 'm'
// for anything it does not recognise. A default is not a certainty, and this
// gate blocks. Unrecognised gender returns null and the check stands down.
function heroPronounGender(childGender) {
  const g = String(childGender || '').trim().toLowerCase();
  if (/^(בן|boy|male|זכר)$/.test(g)) return 'm';
  if (/^(בת|girl|female|נקבה)$/.test(g)) return 'f';
  return null;
}

function measurePronounClarity(pages, childName, cast, childGender) {
  const child = String(childName || '').trim();
  const heroGender = heroPronounGender(childGender);
  // The child is never a legitimate cast entry (law 4 fails the book for it),
  // but if a writer sneaks one in, dropping it here keeps this check from
  // treating the hero as "another character".
  const names = (cast || [])
    .map(c => String(c?.nameInStory || '').trim())
    .filter(n => n.length > 1 && n !== child);
  // No cast, no child's name, or no certain hero gender — all three leave the
  // check unable to decide, and all three must look like "did not run", never
  // like "passed".
  if (!names.length || !child || !heroGender) {
    return {
      ran: false, hits: [], tested: 0, names, heroGender,
      why: !heroGender ? 'אין מין ודאי לגיבור' : (!child ? 'אין שם לילד' : 'אין רשימת דמויות'),
      otherGender: [],
    };
  }
  const heroPronoun = heroGender === 'm' ? 'הוא' : 'היא';
  const hits = [];
  // Flagged nowhere, but counted and printed: the sentences the gate looked at
  // and let through on gender alone. Without this the fix is invisible and the
  // next reader cannot tell a correct pass from a blind one.
  const otherGender = [];
  let tested = 0;
  pages.forEach((p, i) => {
    const sentences = splitSentences(p.text);
    for (let k = 1; k < sentences.length; k++) {
      const cur = sentences[k];
      if (!LEADING_PRONOUN.test(cur)) continue;
      const pronoun = cur.match(LEADING_PRONOUN)[0];
      const prev = sentences[k - 1];
      const others = names.filter(n => prev.includes(n));
      if (!others.length) continue;
      if (prev.includes(child)) continue;
      // The gender test goes here, AFTER the other two conditions, so `tested`
      // still counts only real candidates and the skip list holds only the
      // sentences this rule would otherwise have blocked.
      if (pronoun !== heroPronoun) {
        otherGender.push({ i, pronoun, other: others.join(', '), prev, cur });
        continue;
      }
      tested++;
      hits.push({ i, pronoun, other: others.join(', '), prev, cur });
    }
  });
  return { ran: true, hits, tested, names, heroGender, otherGender };
}

// ── requirement 14, the other direction: the name must not open two
// consecutive sentences ──────────────────────────────────────────────────────
// Owner ruling 2026-12-23 ("ריכוך כלל 14"). measurePronounClarity above stops
// the pronoun that reaches ACROSS another character; this stops the opposite
// disease — the name hammered at the head of sentence after sentence
// ("מילאן נבו רץ. מילאן נבו קרא.") when a pronoun carries no ambiguity at all.
// Together they are the two sides of one rule: after somebody else, the name;
// after the hero, not the name again.
//
// What counts as "opens with the name" — three deliberate narrowings, all of
// them running the permissive way, because this blocks:
//  · EXACT first-word match only, no prefix stripping. "הגל" is not the name
//    "גל" — it is the word "wave" — and coreMatches-style stripping would
//    block a correct book for a child with a one-syllable name. A prefixed
//    name ("ונועם רץ. ונועם קפץ") is therefore MISSED; a miss costs the
//    owner's eye, an over-block costs rewriting a correct book.
//  · A sentence that opens with a quote mark is dialogue and is skipped:
//    "נועם! נועם!" קראה אמא — a mother calling the child's name twice is a
//    vocative, not hero narration. This needs its own splitter: splitSentences
//    STRIPS leading quote marks, which is right for length counting and wrong
//    here, where the quote mark is the evidence.
//  · Pairs are counted WITHIN a page only, like measurePronounClarity: a page
//    turn is a breath, and the page is the unit the editor repairs.
// For a multi-word name ("מילאן נבו") the FIRST token is the name head — the
// story may open sentences with either form and both sound the same hammer.
//
// Honest error shape: a name that is also a common word ("שיר", "אור") can be
// flagged when the common word happens to open the adjacent sentence. Two
// consecutive sentences both opening with the exact same token is the pattern
// the rule exists to stop regardless, so it is reported as a find.
const NAME_SENT_SPLIT = /(?<=[.!?…]["'״”’»)\]]?)\s+|\n+/;
const QUOTE_OPENER = /^[״"'“„]/;
const firstToken = (s) => (String(s || '').toLowerCase().match(/[a-z\u05d0-\u05ea]+/) || [''])[0];

function measureNameOpeners(pages, childName) {
  const head = firstToken(String(childName || '').trim().split(/\s+/)[0]);
  // No name — the check cannot run, and "did not run" must never read as
  // "passed" (the same contract as measurePronounClarity).
  if (!head) return { ran: false, hits: [], tested: 0, head: '', why: 'אין שם לילד' };
  const hits = [];
  let tested = 0;
  pages.forEach((p, i) => {
    const sentences = String(p.text || '')
      .split(NAME_SENT_SPLIT)
      .map(s => s.trim())
      .filter(s => s.length > 1);
    const opens = sentences.map(s => !QUOTE_OPENER.test(s) && firstToken(s) === head);
    opens.forEach((o, k) => {
      if (!o) return;
      tested++;
      if (k > 0 && opens[k - 1]) hits.push({ i, prev: sentences[k - 1], cur: sentences[k] });
    });
  });
  return { ran: true, hits, tested, head };
}

function measureAgeLanguage(pages, age) {
  const lim = sentenceLimits(age);
  const sentences = pages.flatMap((p, i) => splitSentences(p.text).map(s => ({ i, s, w: s.split(/\s+/).length })));
  const mean = sentences.length ? sentences.reduce((a, x) => a + x.w, 0) / sentences.length : 0;
  const tooLong = sentences.filter(x => x.w > lim.max);
  const hard = [], hardAmbiguous = [];
  pages.forEach((p, i) => {
    (String(p.text || '').match(/(?<![א-ת])[א-ת]+(?![א-ת])/g) || []).forEach(w => {
      const base = isHard(w, age);
      if (!base) return;
      const hit = { i, w, base, level: HARD_BY_LEVEL.get(base) };
      (isAmbiguousHard(base) ? hardAmbiguous : hard).push(hit);
    });
  });
  return {
    limits: lim, mean: Number(mean.toFixed(1)),
    longest: sentences.reduce((a, x) => (x.w > a.w ? x : a), { w: 0, s: '', i: -1 }),
    tooLong, hard, hardAmbiguous, sentences: sentences.length,
    listSize: [...HARD_BY_LEVEL.keys()].filter(w => hardAtAge(w, age)).length,
  };
}

// Requirement 11 — the title. Every clause here is decidable, so this one is a
// real gate and not a sample: word count, a comma or middot, a digit.
// The gate covers the SUBTITLE as well as the title, and that is not tidiness:
// the line the owner disqualified by name — "עפיפון, כוכבים ועוגיות" — was the
// subtitle of arm מ, not its title. A gate that reads only `title` would have
// passed the exact string she rejected, and both lines are printed on the cover.
//
// Owner order 2026-12-23 ("שלב 3 — הכותרות"), three new certain clauses:
//  · THE DELETED FORMULAS ARE BANNED ON THE OUTPUT. The 2026-12-15 ruling
//    deleted "{שם} ו{חפץ}" and "{שם} ו{דמות}" from the DRAW (commit 902e34a),
//    but nothing stopped the writer from producing the shape anyway — a ban on
//    the dice is not a ban on the result. Both banned formulas share one
//    decidable surface: the line OPENS with the child's name and the next word
//    is glued to the conjunction ו ("נועם והכדור", "איתן והשועל"). That exact
//    opening pair is blocked, on the title AND on the subtitle. English books:
//    the literal second word "and" is the same formula. Accepted price, stated:
//    a second word whose own first letter is ו ("ורד") reads as the
//    conjunction and is blocked — on a children's cover after a name, it is.
//  · THE SUBTITLE IS NOT A SECOND TITLE: identical to the title (letters-only)
//    is a certain failure — one line printed twice on a cover.
//  · THE NAME DOES NOT OPEN BOTH LINES of the cover — the cover's version of
//    requirement 14's consecutive-openers rule. Exact first-token match only,
//    same no-prefix-stripping stance as measureNameOpeners.
// Name-dependent clauses run only when a name was given; the honest shape
// carries nameChecked so "did not run" is never read as "passed".
const lettersOnly = (s) => (String(s || '').toLowerCase().match(/[a-z\u05d0-\u05ea]+/g) || []).join(' ');
function measureTitle(title, subtitle, age, childName) {
  const nameToks = (String(childName || '').toLowerCase().match(/[a-z\u05d0-\u05ea]+/g) || []);
  const head = nameToks[0] || '';
  // The formula is "the NAME, then ו-glued word". A multi-word name opens the
  // line in either of its honest forms — "מילאן והגדר" AND "מילאן נבו והכדור"
  // (the second is a real subtitle from book 6435ab72 that the head-only check
  // missed in calibration) — so both prefixes are tried: the head alone, and
  // the full name. Whichever matches, the word AFTER it must be the formula's ו.
  const conj = (w) => /^ו[א-ת]{2,}$/.test(w || '') || w === 'and';
  const formulaOpen = (t) => {
    if (!head) return false;
    const toks = (String(t).toLowerCase().match(/[a-z\u05d0-\u05ea]+/g) || []);
    if (toks[0] !== head) return false;
    if (conj(toks[1])) return true;
    return nameToks.length > 1 && nameToks.every((n, j) => toks[j] === n) && conj(toks[nameToks.length]);
  };
  const one = (raw, what, required) => {
    const t = String(raw || '').trim();
    const words = t ? t.split(/\s+/).length : 0;
    const reasons = [];
    if (!t) { if (required) reasons.push(`אין ${what}`); return { t, words, reasons }; }
    if (words > 5) reasons.push(`${what}: ${words} מילים (מקסימום 5)`);
    if (/[,·•;]/.test(t)) reasons.push(`${what}: פסיק או נקודה אמצעית — סגנון רשימה`);
    if (/\d/.test(t)) reasons.push(`${what}: מספר`);
    const hard = t.split(/\s+/).map(w => isHard(w.replace(/[^א-ת]/g, ''), age)).filter(Boolean);
    if (hard.length) reasons.push(`${what}: מילה קשה לגיל ${age} — ${hard.join(', ')}`);
    if (formulaOpen(t)) reasons.push(`${what}: הנוסחה "{שם} ו..." ("${t}") — הדפוס שנמחק מההגרלה אסור גם על הפלט`);
    return { t, words, reasons };
  };
  const a = one(title, 'כותרת', true);
  const b = one(subtitle, 'כותרת משנה', false);
  const reasons = [...a.reasons, ...b.reasons];
  if (a.t && b.t && lettersOnly(a.t) === lettersOnly(b.t)) {
    reasons.push(`כותרת המשנה זהה לכותרת ("${b.t}") — אותה שורה פעמיים על הכריכה`);
  }
  if (head && b.t && firstToken(a.t) === head && firstToken(b.t) === head) {
    reasons.push(`השם פותח גם את הכותרת וגם את כותרת המשנה — שתי שורות הכריכה נפתחות באותו שם`);
  }
  return { title: a.t, words: a.words, subtitle: b.t, subtitleWords: b.words,
           nameChecked: !!head, pass: reasons.length === 0, reasons };
}

// The quote angle, the measurable half. The angle's own definition — "a short
// line actually said aloud inside the story" — is a hard count: the title's
// letters either appear in the pages or they do not. Letters-only match, so
// punctuation and quote marks cannot fake a miss. The other half of the
// owner's requirement — the quote must be understandable ALONE on a cover
// ("פתחתי את הפיל" is the forbidden example) — is a judgement, and judgements
// go to the writer as guidance, never to a gate (owner order 2026-12-23).
// Runs only when THIS book's drawn angle is "quote" and the writer did not
// declare it dropped; every other case reports "did not run", never "passed".
function measureQuoteTitle(story) {
  const draw = story?.varietyDraw;
  if (!draw || String(draw.titleAngle || '') !== 'quote') {
    return { ran: false, found: null, why: 'זווית הכותרת אינה ציטוט' };
  }
  if ((draw.echo?.dropped || []).map(String).includes('quote')) {
    return { ran: false, found: null, why: 'הכותב הודיע שוויתר על זווית הציטוט' };
  }
  const t = lettersOnly(story?.title);
  if (!t) return { ran: false, found: null, why: 'אין כותרת למדוד' };
  const text = lettersOnly((story?.pages || []).map(p => p?.text || '').join(' '));
  return { ran: true, found: text.includes(t), title: String(story.title).trim() };
}

// The owner asked for "the list of words the editor replaced". A model's own
// account of its own edits is not that list — it is a claim. This is the list,
// measured: the writer's text and the editor's text are tokenised and
// set-differenced, so a word is reported as removed only because it is really
// absent afterwards. What a set diff CANNOT do is pair them up — it shows what
// disappeared and what appeared, never that X became Y; the pairing is for the
// eye. Hard-list hits are marked, because those are the ones requirement 10 is
// about.
function diffWords(pre, post, age) {
  const words = (s) => new Set(
    [s.title, s.subtitle, ...(s.pages || []).map(p => p.text)].join(' ')
      .match(/(?<![א-ת])[א-ת]+(?![א-ת])/g) || []);
  const a = words(pre), b = words(post);
  const removed = [...a].filter(w => !b.has(w));
  const added = [...b].filter(w => !a.has(w));
  const hard = (list) => list.filter(w => isHard(w, age));
  return {
    removed, added,
    removedHard: hard(removed), addedHard: hard(added),
    hardBefore: hard([...a]), hardAfter: hard([...b]),
  };
}

// Applies an editor's reply by taking its TEXT and nothing else.
//
// The editor is asked to return the same JSON it received, and it does — but it
// has no business re-stating the image instructions, and a field it echoed
// imperfectly would silently rewrite what the illustrator sees. imagePrompt /
// outfit / hands / coverMoment are therefore read from the ORIGINAL every time,
// never from the editor's copy: the only path by which the editor can change a
// book is its prose.
//
// That matters for supreme law 1 as much as for law 3 — those four fields are
// where the closed-scene rule and the hands rule live, and they have already
// passed the English-only gate upstream. An editor working in Hebrew that
// touched them could put Hebrew letters back into an image instruction after
// the gate that forbids it has already run.
//
// Lives here rather than in server.js because the experiment harness merged
// differently — `{ ...story, ...edited }`, i.e. it accepted the editor's image
// prompts wholesale. For the TEXT the owner read and approved the two are
// identical, so no approved text is in question; but the harness is supposed to
// be the thing that proves what production does, and on this one point it did
// not. Both now call this.
function mergeEditedText(original, edited) {
  // An empty or missing field means "the editor did not return this", not "the
  // editor wants it blank". A blank page text would ship a blank page.
  const pick = (next, prev) => {
    const s = typeof next === 'string' ? next.trim() : '';
    return s ? next : prev;
  };
  return {
    ...original,
    title:    pick(edited?.title,    original.title),
    subtitle: pick(edited?.subtitle, original.subtitle),
    pages: (original.pages || []).map((p, i) => ({
      ...p,
      text: pick(edited?.pages?.[i]?.text, p.text),
    })),
  };
}

// Requirements 17 and 19 — owner ruling 2026-12-07. Both are measured and
// REPORT ONLY, and the reason is in the file's own history: a prompt clause with
// no measurement behind it does not move (the full editor pass obeyed "replace
// hard words" by replacing one word per book). So these are counted, named and
// printed — but they do not block, because neither is certain:
//   · 17 is an exact literal: a bare "הילד"/"הילדה" with the definite article,
//     standing for the hero. CERTAIN as a string, but it can legitimately mean
//     a DIFFERENT child in the story ("ילדה בשם מאיה... הילדה צחקה"). That
//     ambiguity is exactly the kind this project sends to the eye.
//   · 19 catches one shape only — a static adult verb next to the adult's name
//     ("אמא עמדה לידו"). A static posture is not automatically wrong; it is
//     wrong when it is the adult's ONLY appearance, and that needs judgement.
// `adultNames` comes from the law-4 cast where there is one, so the check does
// not guess who the adult is. Without a cast, the common Hebrew family words
// are used and the report says so.
const STATIC_ADULT_VERB = /(עמד|עמדה|ישב|ישבה|הביט|הביטה|חייך|חייכה|הסתכל|הסתכלה|צפה|צפתה)/;
const DEFAULT_ADULTS = ['אמא', 'אבא', 'סבתא', 'סבא'];

function measureNamedChild(pages, childName, cast) {
  const child = String(childName || '').trim();
  const castNames = (cast || []).map(c => String(c?.nameInStory || '').trim()).filter(Boolean);
  const adultNames = castNames.filter(n => DEFAULT_ADULTS.includes(n));
  const usedAdults = adultNames.length ? adultNames : DEFAULT_ADULTS;
  const fromCast = adultNames.length > 0;

  // Requirement 17a — the hero called "הילד"/"הילדה" instead of by name.
  const childWord = [];
  // Requirement 17b — literary inversion: verb before the hero's name. Only
  // the hero's own name, and only sentence-initial, so it is a pattern and not
  // a parse. "עלה נועם על הגשר" fires; "אמר נועם" fires; "נועם עלה" does not.
  const inverted = [];
  // Requirement 19 — the static adult.
  const staticAdult = [];

  pages.forEach((p, i) => {
    splitSentences(p.text).forEach(s => {
      const t = String(s).trim();
      (t.match(/(?<![א-ת])ה(?:ילד|ילדה)(?![א-ת])/g) || [])
        .forEach(w => childWord.push({ i, w, s: t }));
      if (child) {
        const m = t.match(new RegExp(`^(?:ו)?([א-ת]{2,})\\s+${child}(?![א-ת])`));
        if (m) inverted.push({ i, w: m[1], s: t });
      }
      for (const a of usedAdults) {
        if (!t.includes(a)) continue;
        // The verb must sit immediately after the adult's name, or immediately
        // before it. Anywhere else in the sentence and it may belong to anyone.
        const near = new RegExp(`(?:${a}\\s+${STATIC_ADULT_VERB.source}|${STATIC_ADULT_VERB.source}\\s+${a})(?![א-ת])`);
        const m = t.match(near);
        if (m) staticAdult.push({ i, adult: a, phrase: m[0], s: t });
      }
    });
  });
  return { childWord, inverted, staticAdult, adults: usedAdults, fromCast };
}

// The blocking clauses of law 3, enumerated once, each with the words to say
// when it fires. `measure` derives `blocking` from this and from nothing else,
// so a caller that wants to know WHY a book failed can never drift from the
// verdict that failed it. The alternative — a boolean here and a separate list
// of reasons at the call site — is two copies of the same rule, which is the
// exact mistake that put the writing rules in server.js out of step with the
// experiment that proved them.
//
// Two things are deliberately NOT clauses: spelling, which needs a reader, and
// the gender coverage gap — a form the checker cannot classify must not block a
// book, only be reported. Gender MISmatches the checker is confident about do
// block. Sentence length and the title gate are decidable, so they block. Hard
// words block too (owner ruling 2026-12-03, overriding the earlier "report
// only"): the list is still not a lexicon and still cannot prove a text is
// easy, but a word on it is on it because it was read and judged, so a POSITIVE
// hit is a real finding. The honesty mandate survives in the report: "0" is
// still only "none of the ones I know".
function law3Failures(m) {
  const f = [];
  if (m.pages !== 12)                      f.push(`${m.pages}/12 עמודים`);
  if (m.emotion.length)                    f.push(`תוויות רגש: ${[...new Set(m.emotion)].join(', ')}`);
  if (m.narrator.length)                   f.push(`קריאות מספר: ${[...new Set(m.narrator)].join(', ')}`);
  if (m.present.length)                    f.push(`הווה בקריינות: ${[...new Set(m.present)].join(', ')}`);
  if (!m.framing.pass)                     f.push(`שער מסגור: ${m.framing.reasons.join('; ')}`);
  if (m.gender.mismatches.length)          f.push(`${m.gender.mismatches.length} אי-התאמות מין`);
  if (m.outOfRange.length)                 f.push(`אורך עמוד מחוץ לתקן ${m.range[0]}–${m.range[1]}: ${m.outOfRange.map(x => `עמ' ${x.i}=${x.w}`).join(', ')}`);
  if (m.ageLang.mean > m.ageLang.limits.mean) f.push(`ממוצע משפט ${m.ageLang.mean} > ${m.ageLang.limits.mean}`);
  if (m.ageLang.tooLong.length)            f.push(`${m.ageLang.tooLong.length} משפטים ארוכים מ-${m.ageLang.limits.max} מילים`);
  if (m.ageLang.hard.length)               f.push(`מילים קשות: ${m.ageLang.hard.map(h => `עמ' ${h.i} "${h.w}"`).join(', ')}`);
  // No "כותרת:" prefix here — measureTitle's reasons already name which of the
  // two they are about ("כותרת" / "כותרת משנה"), and prefixing produced
  // "כותרת: כותרת: 9 מילים" in the 2026-12-03 calibration.
  if (!m.title.pass)                       f.push(m.title.reasons.join('; '));
  // The quote angle's measurable half. Blocks only on a certain miss; a book
  // whose angle is not "quote" reports "did not run", never a pass or failure.
  if (m.quoteTitle?.ran && !m.quoteTitle.found) f.push(
    `זווית הכותרת היא ציטוט, אבל הכותרת "${m.quoteTitle.title}" אינה מופיעה בטקסט הסיפור — ציטוט חייב להיאמר בסיפור עצמו`);
  // Requirement 12. Blocks only on a hit; "could not run" is reported in
  // formatMeasurement and never counted as a pass or as a failure.
  if (m.pronounClarity.hits.length)        f.push(`כינוי שמגיע מעבר לדמות אחרת: ${
    m.pronounClarity.hits.map(h => `עמ' ${h.i} "${h.prev} | ${h.cur}" ("${h.other}" במשפט הקודם, ואחריו "${h.pronoun}")`).join('; ')}`);
  // Requirement 14, the other direction. Blocks only on a hit; "could not run"
  // is reported in formatMeasurement and never counted either way.
  if (m.nameOpeners.hits.length)           f.push(`השם פותח שני משפטים רצופים: ${
    m.nameOpeners.hits.map(h => `עמ' ${h.i} "${h.prev} | ${h.cur}"`).join('; ')}`);
  return f;
}

function measure(story, childName, childGender, childAge) {
  const [lo, hi] = wordRange(childAge);
  const pages = story.pages || [];
  const all = pages.map(p => p.text || '').join('\n');
  const emotion = findEmotionLabels(all);
  const narrator = findNarratorCalls(all);
  const present = findPresentTense(all);
  const ambiguousTense = findAmbiguousTense(all);
  const rep = measureRepetition(pages, childName);
  const framing = measureFraming(pages);
  const overlap = worstSceneOverlap(pages);
  const wordCounts = pages.map(p => String(p.text || '').trim().split(/\s+/).length);
  const gender = measureGender(pages, childGender, childName);
  const pronouns = measurePronounMix(pages);
  const outOfRange = wordCounts.map((w, i) => ({ i, w })).filter(x => x.w < lo || x.w > hi);
  const ageLang = measureAgeLanguage(pages, childAge);
  const title = measureTitle(story.title, story.subtitle, childAge, childName);
  const quoteTitle = measureQuoteTitle(story);
  const sounds = findSoundWords(pages, childName);
  // The cast comes from the story's own law-4 declaration. Read here rather
  // than passed in, so every existing caller of measure() gets the check
  // without a signature change — and so a story without a scenePlan reports
  // "could not run" instead of throwing.
  const pronounClarity = measurePronounClarity(pages, childName, story?.scenePlan?.cast, childGender);
  const nameOpeners = measureNameOpeners(pages, childName);
  const namedChild = measureNamedChild(pages, childName, story?.scenePlan?.cast);
  const m = {
    pages: pages.length,
    emotion, narrator, present, ambiguousTense, rep, framing, overlap, gender, pronouns,
    wordCounts, range: [lo, hi], outOfRange, ageLang, title, quoteTitle, sounds, pronounClarity,
    nameOpeners, namedChild,
  };
  // The blocking verdict, and the reasons behind it, from one list — see
  // law3Failures above.
  m.failures = law3Failures(m);
  m.blocking = m.failures.length === 0;
  return m;
}

function formatMeasurement(m, label) {
  const L = [];
  L.push(`\n── מדידה ${label} ─────────────────────────────────────`);
  L.push(`  עמודים: ${m.pages}/12`);
  L.push(`  תוויות רגש: ${m.emotion.length}${m.emotion.length ? ` — ${[...new Set(m.emotion)].join(', ')}` : ''}`);
  L.push(`  קריאות מספר: ${m.narrator.length}${m.narrator.length ? ` — ${[...new Set(m.narrator)].join(', ')}` : ''}`);
  L.push(`  הווה בקריינות: ${m.present.length}${m.present.length ? ` — ${[...new Set(m.present)].join(', ')}` : ''}` +
          `${m.ambiguousTense.length ? `  (+${m.ambiguousTense.length} צורות דו-משמעיות שאי אפשר להכריע — ${[...new Set(m.ambiguousTense)].join(', ')} — לא נספרות)` : ''}`);
  L.push(`  חזרתיות: פתיחות כפולות ${m.rep.dupOpenings.length ? m.rep.dupOpenings.join(' / ') : 'אין'}` +
              ` | מבנה כפול ${m.rep.dupFrames.length ? m.rep.dupFrames.join(' / ') : 'אין'}` +
              ` | השם ב-${m.rep.pagesWithName}/${m.pages} עמודים (${m.rep.nameTotal} פעמים)`);
  L.push(`  אורך עמוד (תקן ${m.range[0]}–${m.range[1]} לגיל): ${m.wordCounts.join(', ')}` +
              (m.outOfRange.length ? `  — מחוץ לתקן: ${m.outOfRange.map(x => `עמ' ${x.i}=${x.w}`).join(', ')}` : '  — כולם בתקן'));
  L.push(`  התאמת מין (${m.gender.want === 'f' ? 'בת' : 'בן'}): ${m.gender.mismatches.length} אי-התאמות ודאיות (צמודות לשם)` +
              (m.gender.mismatches.length ? `\n      ${m.gender.mismatches.join('\n      ')}` : '') +
              `\n      ${m.gender.review.length} מקרים לעין אנושית — לא נספרים כשגיאה` +
              (m.gender.review.length ? `\n      ${m.gender.review.join('\n      ')}` : '') +
              `\n      כיסוי: נבדקו ${m.gender.tested} צורות; ${m.gender.unclassified.length} צורות נראו ממוינות ולא סווגו — לא נבדקו` +
              (m.gender.unclassified.length ? ` (${m.gender.unclassified.slice(0, 12).join(', ')}${m.gender.unclassified.length > 12 ? '…' : ''})` : '') +
              `\n      "את" דו-משמעי (כינוי או מילת מושא) — ${m.gender.ambiguousAt.length} מקרים לעין אנושית` +
              (m.gender.ambiguousAt.length ? `: ${m.gender.ambiguousAt.join(' | ')}` : ''));
  L.push(`  "הוא" ב-${m.pronouns.pagesWithHu} עמודים, "היא" ב-${m.pronouns.pagesWithHi} — דמויות משנה: לבדוק בעין שכל דמות עקבית`);
  L.push(`  שער מסגור: ${m.framing.pass ? 'PASS' : 'FAIL'} ${JSON.stringify(m.framing.counts)}${m.framing.reasons.length ? ` — ${m.framing.reasons.join('; ')}` : ''}`);
  L.push(`  דמיון מקסימלי בין שתי סצנות: ${(m.overlap.worst * 100).toFixed(0)}%${m.overlap.where ? ` (עמודים ${m.overlap.where.join(' ו-')})` : ''}`);
  L.push(`  כותרת: "${m.title.title}" (${m.title.words} מילים) | כותרת משנה: "${m.title.subtitle}" (${m.title.subtitleWords} מילים)` +
          ` — ${m.title.pass ? 'עוברות' : 'נפסל: ' + m.title.reasons.join('; ')}` +
          (m.title.nameChecked ? '' : ' (בדיקות השם על הכותרות לא רצו — אין שם)'));
  if (m.quoteTitle) L.push(`  זווית ציטוט (11): ${m.quoteTitle.ran
    ? (m.quoteTitle.found ? `הכותרת "${m.quoteTitle.title}" נמצאה בטקסט הסיפור — עוברת`
                          : `הכותרת "${m.quoteTitle.title}" לא נמצאה בטקסט הסיפור — נפסל`)
    : `לא רצה — ${m.quoteTitle.why}`}`);
  L.push(`  אורך משפט (תקן לגיל: ממוצע עד ${m.ageLang.limits.mean}, מקסימום ${m.ageLang.limits.max}): ממוצע ${m.ageLang.mean} על ${m.ageLang.sentences} משפטים, הארוך ביותר ${m.ageLang.longest.w} מילים` +
          (m.ageLang.tooLong.length ? `\n      ${m.ageLang.tooLong.length} משפטים חורגים: ${m.ageLang.tooLong.map(x => `עמ' ${x.i} (${x.w})`).join(', ')}` : '') +
          `\n      הארוך ביותר: "${m.ageLang.longest.s}"`);
  L.push(`  מילים קשות לגיל: ${m.ageLang.hard.length}` +
          (m.ageLang.hard.length ? ` — ${m.ageLang.hard.map(h => `עמ' ${h.i}: ${h.w} (${h.level})`).join(' | ')}` : '') +
          `\n      חוסמת. הרשימה הרלוונטית לגיל הזה היא ${m.ageLang.listSize} מילים, והיא רשימה ולא מילון:` +
          ` "0" פירושו "אף אחת מאלה שאני מכיר" — לא "הטקסט קל".` +
          `\n      דו-משמעיות (לא חוסמות, עוברות לעורכת להכרעה לפי ההקשר): ${m.ageLang.hardAmbiguous.length}` +
          (m.ageLang.hardAmbiguous.length ? ` — ${m.ageLang.hardAmbiguous.map(h => `עמ' ${h.i}: ${h.w}`).join(' | ')}` : ''));
  L.push(`  מילות צליל לא מוכרות: ${m.sounds.length}` +
          (m.sounds.length ? ` — ${m.sounds.map(s => `עמ' ${s.i}: "${s.w}" (${s.why})`).join(' | ')}` : '') +
          `\n      זיהוי לפי צורה, לא לפי מילון — "מילה בודדת כמשפט" תופסת גם שורת דיבור קצרה תקינה. לא חוסמת, עוברת לעורכת.`);
  L.push(`  בהירות כינויים: ${m.pronounClarity.ran
    ? `${m.pronounClarity.hits.length} מתוך ${m.pronounClarity.tested} משפטים שנפתחים ב"${m.pronounClarity.heroGender === 'f' ? 'היא' : 'הוא'}" (מין הגיבור)` +
      (m.pronounClarity.hits.length
        ? `\n      ${m.pronounClarity.hits.map(h => `עמ' ${h.i}: "${h.prev} | ${h.cur}" — "${h.other}" במשפט הקודם`).join('\n      ')}`
        : '') +
      `\n      חוסמת. נבדקת מול השמות שהכותב הצהיר ברשימת הדמויות (${m.pronounClarity.names.join(', ')}),` +
      ` ורק בפתח משפט. מחמיצה כינוי באמצע משפט ודמות שהוצגה בכינוי בלבד.` +
      `\n      ${m.pronounClarity.otherGender.length} משפטים נבדקו ועברו בגלל מין הכינוי — כינוי בן המין ההפוך` +
      ` לא יכול להיות הגיבור, ולכן אין "חזרה אליו בכינוי":` +
      (m.pronounClarity.otherGender.length
        ? `\n      ${m.pronounClarity.otherGender.map(h => `עמ' ${h.i}: "${h.prev} | ${h.cur}"`).join('\n      ')}`
        : ' אין.')
    : `לא רצה — ${m.pronounClarity.why}.` +
      `\n      "לא רצה" אינו "עבר": הבדיקה הזאת לא אמרה דבר על הספר הזה.`}`);
  L.push(`  שם בפתח שני משפטים רצופים (14): ${m.nameOpeners.ran
    ? `${m.nameOpeners.hits.length} זוגות מתוך ${m.nameOpeners.tested} משפטים שנפתחים בשם ("${m.nameOpeners.head}")` +
      (m.nameOpeners.hits.length
        ? `\n      ${m.nameOpeners.hits.map(h => `עמ' ${h.i}: "${h.prev} | ${h.cur}"`).join('\n      ')}`
        : '') +
      `\n      חוסמת. השוואה מדויקת למילה הראשונה בלבד: פתיחת דיבור במרכאות לא נספרת,` +
      ` ושם עם תחילית ("ו${m.nameOpeners.head}") לא נספר — "הגל" אינו השם "גל". זוגות נספרים בתוך עמוד בלבד.`
    : `לא רצה — ${m.nameOpeners.why}.` +
      `\n      "לא רצה" אינו "עבר": הבדיקה הזאת לא אמרה דבר על הספר הזה.`}`);
  L.push(`  שם במקום "הילד/ה" (17א): ${m.namedChild.childWord.length} מופעים` +
          (m.namedChild.childWord.length
            ? `\n      ${m.namedChild.childWord.map(x => `עמ' ${x.i}: "${x.s}"`).join('\n      ')}`
            : '') +
          `\n      לא חוסמת: "הילדה" יכולה להיות דמות משנה ולא הגיבורה. עוברת לעין.`);
  L.push(`  סדר מילים ספרותי (17ב): ${m.namedChild.inverted.length} מופעים` +
          (m.namedChild.inverted.length
            ? `\n      ${m.namedChild.inverted.map(x => `עמ' ${x.i}: "${x.w}" לפני השם — "${x.s}"`).join('\n      ')}`
            : '') +
          `\n      לא חוסמת: המילה שלפני השם לא תמיד פועל ("גם נועם צחק" תקין). עוברת לעין.`);
  L.push(`  מבוגר סטטי (19): ${m.namedChild.staticAdult.length} מופעים` +
          (m.namedChild.staticAdult.length
            ? `\n      ${m.namedChild.staticAdult.map(x => `עמ' ${x.i}: "${x.phrase}" — "${x.s}"`).join('\n      ')}`
            : '') +
          `\n      ${m.namedChild.fromCast
            ? `מבוגרים מרשימת הדמויות המוצהרת: ${m.namedChild.adults.join(', ')}.`
            : `אין רשימת דמויות — נבדקו מילות המשפחה הנפוצות (${m.namedChild.adults.join(', ')}), ולכן מבוגר בשם אחר לא נבדק בכלל.`}` +
          `\n      לא חוסמת: תנוחה סטטית פסולה רק אם זו ההופעה היחידה של המבוגר, וזו הכרעה לעין.`);
  L.push(`  פסילה אוטומטית: ${m.blocking ? 'עובר' : 'נפסל'}`);
  return L.join('\n');
}

const printMeasurement = (m, label) => console.log(formatMeasurement(m, label));

// ─────────────────────────── prompts (law 3) ─────────────────────────────────
// Owner-approved one-shot sample page for the "example" arm. Deliberately a
// DIFFERENT plot from any test book (a puddle, not a fox), so the model copies
// the manner and not the story. Gender corrected by the owner 2026-12-03:
// Noa is a girl, so "זאת הייתי אני".
const SAMPLE_PAGE =
  'נועה עמדה מול השלולית הגדולה. היא הרימה רגל אחת, בדקה את המים בקצה הנעל, והורידה אותה בחזרה. ' +
  '"את קודם," אמרה לבובה. הבובה לא זזה. נועה נשמה עמוק, קפצה בשתי רגליים, והמים עלו עד הברכיים שלה. ' +
  '"ראית?" היא אמרה. "זאת הייתי אני."';

// Requirement 10 — age-appropriate language. Owner ruling 2026-12-03, after
// reading the blind arms: the age-4 test book contained רידדה, קרצה, חותכן,
// השחימו, הזהיבו, גבעולים, התרופפה, ניתר, חרטום — none of which a 3–4 year old
// understands. Word COUNT per page was already in the law; vocabulary and
// sentence length were not, and they are what age-fit actually means.
function ageLanguageRule(age) {
  const a = Number(age) || 4;
  if (a <= 3) return 'מילים יומיומיות בלבד, משפטים קצרים מאוד. חזרה קצבית מותרת ואף רצויה.';
  if (a <= 5) return 'מילים מוכרות, משפטים קצרים. לכל היותר מילה חדשה אחת בעמוד, ורק אם ההקשר באותו עמוד מסביר אותה.';
  return 'אוצר מילים עשיר יותר ומשפטים ארוכים יותר מותרים, אבל עדיין בלי מילים ספרותיות נדירות.';
}

// Thresholds, not guesses: measured on the arm the owner chose (age 4), whose
// sentences averaged 6.8 words with a longest of 12. The caps sit above what
// the chosen arm already produces, so they constrain drift without rejecting
// the standard that was approved.
function sentenceLimits(age) {
  const a = Number(age) || 4;
  if (a <= 3) return { mean: 7,  max: 10 };
  if (a <= 5) return { mean: 10, max: 14 };
  return { mean: 14, max: 20 };
}

// Owner ruling 2026-12-03: law 3 applies to EVERY book, in every language.
// The clauses are therefore phrased relative to "the story's language" rather
// than to Hebrew, and `lang` only names that language for the model — it never
// switches a rule on or off. The examples stay Hebrew and are labelled as
// examples: they are the real sentences the owner read and rejected, and
// inventing untested English equivalents would be a worse lie than labelling.
// `childName` is the fourth parameter and not the first on purpose: three
// callers already pass the first three positionally. It is only used inside the
// rule-14 example, and when it is missing the example falls back to a labelled
// placeholder rather than printing an empty gap — a prompt that reads
// "אמא פתחה את הסל.  שם בפנים" teaches the model nothing.
function law3Rules(childAge, childGender, bookLanguage = 'he', childName = '') {
  const [lo, hi] = wordRange(childAge);
  // The two paths spell gender differently and always have: the wizard stores
  // בת/בן, the template inputs store ילדה/ילד (see vals.genderNote in
  // server.js). A regex that knew only one spelling silently told the model
  // "זכר" for every girl in template mode — found 2026-12-03 while wiring law 3
  // into that path, which is the kind of defect a shared module surfaces and
  // two separate copies hide.
  const isGirl = /^(בת|ילדה|girl|female|נקבה)$/i.test(String(childGender || '').trim());
  const g = isGirl ? 'נקבה (בת)' : 'זכר (בן)';
  const lang = String(bookLanguage || 'he') === 'en' ? 'אנגלית' : 'עברית';
  const nm = String(childName || '').trim() || '[שם הילד/ה]';
  return `חוק 3 — איכות כתיבה. חל על הסיפור בכל שפה שבה הוא נכתב (כאן: ${lang}). כל סעיף הוא כשל בפני עצמו:
1. בלי שגיאות כתיב ותחביר. קרא כל משפט שוב לפני שאתה מחזיר אותו.
2. בלי תוויות רגש. אסור "הרגיש", "בשמחה", "בהתרגשות", "בהתלהבות", "בסקרנות", "מאושר", "נהנה", "נרגש", "שאג בהתרגשות" וכל צורה דומה. הרגש עולה מפעולה, מהגוף ומהדיבור — "נשמה עמוק", "הצמידה את ידיה לחזה", "אל תפחד, אני פה". לכתוב שילד שמח זה לספר; להראות מה הוא עשה זה לכתוב.
3. בלי חזרתיות מגמתית: לא אותו מבנה משפט פעמיים, לא אותה פתיחה לשני עמודים, ולא שם הילד/ה בכל עמוד. בחלק מהעמודים "הוא"/"היא" או כלום.
4. בלי קריאות של המספר. אסור "מה כיף...", "מה מחכה לו?", "איזה יום!". סימן קריאה או שאלה מותר רק בתוך דיבור של דמות, לא בקריינות.
5. זמן עבר בכל הקריינות. הווה מותר רק בתוך דיבור.
6. עלילה עם רצון, מכשול ופתרון. מה הילד/ה רוצה, מה מונע, איך נפתר. כל קו עלילה שנפתח — נסגר לפני סוף הספר.
7. פרטים קונקרטיים והיגיון של ילד, וקצב שעובד בקריאה בקול.
8. ${lo}–${hi} מילים בכל עמוד — זה התקן לגיל ${childAge}. לא פחות ולא יותר.
9. התאמת מין: הילד/ה ${g}. כל פועל, שם תואר וכינוי שמתייחס אליו/ה — באותו מין. כולל דיבור של הילד/ה על עצמו/ה ופנייה אליו/ה. דמויות משנה: כל דמות במין שלה, עקבי לאורך כל הספר.
10. התאמה לגיל — ${ageLanguageRule(childAge)}
    משפט ממוצע עד ${sentenceLimits(childAge).mean} מילים, ומשפט אחד לא יעבור ${sentenceLimits(childAge).max} מילים.
    הכלל: כל מילה שילד/ה בגיל ${childAge} לא היה/הייתה אומר/ת בעצמו/ה — אסורה, בכל שפה. דוגמאות אמיתיות מספר שנפסל (בעברית): "רידדה", "קרצה", "חותכן", "השחימו", "הזהיבו", "גבעולים", "התרופפה", "ניתר", "חרטום". במקומן: "לחצה את הבצק", "חתכה", "צורה לעוגיות", "נעשו חומות", "עשב", "השתחרר", "קפץ", "אף".
11. כותרת וכותרת משנה: קצרות וחמות, כמו של ספר ילדים אמיתי, **עד 5 מילים כל אחת**. בלי נקודה אמצעית, בלי פסיקים, בלי רשימה ("עפיפון, כוכבים ועוגיות" — פסול), בלי מספרים. שתיהן עומדות גם בכלל הגיל, ושתיהן בשפת הסיפור.
    **נוסחת המדף אסורה — בשתי השורות:** כותרת או כותרת משנה שנפתחת בשם ואחריו ו' החיבור ("${nm} והכדור", "איתן והשועל הזהוב") פסולה. זו הנוסחה שכל מדף כבר מלא בה, והיא נבדקת אוטומטית ופוסלת.
    **כותרת המשנה היא נשימה שנייה, לא כותרת שנייה:** היא מוסיפה משהו שהכותרת לא אמרה — לא חוזרת עליה, לא נפתחת באותו שם כשהכותרת כבר נפתחת בו, ולא מסגירה את התפנית. זהות לכותרת ושם בפתח שתי השורות — נבדקים אוטומטית ופוסלים.
    **אם הכותרת היא ציטוט מהסיפור:** היא חייבת להיות מובנת לבדה על כריכה, למי שעוד לא קרא את הסיפור. "פתחתי את הפיל" — פסול: בלי ההקשר זה חסר פשר. והציטוט חייב באמת להיאמר בתוך הסיפור — זה נבדק אוטומטית ופוסל.
12. בלי שום דבר שמרגיש "נכתב על ידי מכונה": לא כותרת-רשימה, לא סגירת מעגל מושלמת בכל עמוד, ולא ספירת מספרים שחוזרת לאורך הסיפור.
13. מילות צליל — רק כאלה שכל ילד **בשפת הסיפור** מכיר. בעברית: "בום", "טיק-טק", "נם-נם", "הופ". **אסורה מילת צליל שמושאלת משפה אחרת** — בספר עברי אסור "קראק", "קראנץ'", "ווש", "בנג", שהן אנגלית באותיות עבריות. אם אין בשפת הסיפור צליל מוכר לאירוע — לתאר אותו במילים: "העוגייה נשברה לשניים", לא "קראק".
14. כינוי ברור — לשני הכיוונים. **אם במשפט הקודם פעלה דמות אחרת — המשפט הבא חוזר לשם הילד/ה, לא ל"הוא"/"היא".** דוגמה אמיתית שנפסלה: "אמא פתחה את הסל. הוא שם בפנים את המלפפון." — אסור. כך כן: "אמא פתחה את הסל. ${nm} שם בפנים את המלפפון." זה מצמצם את סעיף 3: "הוא"/"היא" בפתח משפט מותרים רק כשהילד/ה עצמו/ה פעל/ה במשפט שלפניו. **ובכיוון השני — השם לא פותח שני משפטים רצופים.** כשהילד/ה פעל/ה במשפט הקודם ואין שום עמימות, המשפט הבא נפתח ב"הוא"/"היא" או במילה אחרת — לא בשם שוב. אסור: "${nm} ${isGirl ? 'רצה' : 'רץ'} אל הדלת. ${nm} ${isGirl ? 'פתחה' : 'פתח'} אותה." כך כן: "${nm} ${isGirl ? 'רצה' : 'רץ'} אל הדלת. ${isGirl ? 'היא פתחה' : 'הוא פתח'} אותה." שני הכיוונים נבדקים אוטומטית ופוסלים.
15. היגיון ברור לגיל. כל פעולה מובנת מהטקסט עצמו — מי עשה, במה, ולמה. הקורא לא צריך להשלים בעצמו. דוגמה אמיתית שנפסלה: "רגל אחת נכנסה למים. אמא פתחה את הסל. הוא הוציא את הרגל מהמים ושם את הדובי בסל." — של מי הרגל, ולמה הדובי נכנס לסל. כך כן: לכתוב שהרגל היא של הילד/ה, ולכתוב שהדובי נכנס לסל כדי שלא יירטב.
16. ביטחון. ${Number(childAge) >= 5 ? `הילד/ה בגיל ${childAge} יכול/ה להיות לבד בסצנה, אבל לא במצב מסוכן בלי מבוגר.` : `הילד/ה בגיל ${childAge} — **בכל סצנה מחוץ לבית מבוגר נמצא בקרבת מקום**, ורואים אותו בטקסט או בתמונה. דוגמה אמיתית שנפסלה: ילד בן 3 יוצא לבד מהחצר אל שביל, פוגש כלב זר ונכנס בין שיחים — ארבעה עמודים בלי מבוגר. כך כן: אמא הולכת איתו, או נמצאת בפתח ורואים אותה.`}
17. **${nm} או כינוי — לא "הילד"/"הילדה".** אסור לקרוא לגיבור/ה "הילד", "הילדה", "הקטן", "הקטנה". יש לו/ה שם, והשם הוא מה שההורה קונה. וגם — **סדר מילים של דיבור, לא של ספרות**: קודם מי, אחר כך מה עשה. אסור "עלה ${isGirl ? 'הילדה' : 'הילד'} על הגשר", אסור "${isGirl ? 'אמרה היא' : 'אמר הוא'}", אסור "אל הגדר רץ ${nm}". כך כן: "${nm} ${isGirl ? 'עלתה' : 'עלה'} על הגשר", "${nm} ${isGirl ? 'רצה' : 'רץ'} אל הגדר".
18. **דמות חדשה מוצגת במילה אחת, בכניסה הראשונה שלה.** לא עמוד שלם של הכרות, ולא שם שצץ בלי שנדע מי זה. הצורה: "ילדה בשם מאיה", "ילד בשם גדי", "השכן דני", "הגננת רותי", "כלב בשם בלקי" — ואחר כך רק השם, בלי לחזור על ההצגה.
19. **המבוגר נוכח — אבל פעיל.** סעיף 16 דורש שמבוגר יהיה שם; הוא לא מתיר להעמיד אותו כרקע. אסור שהמבוגר יופיע באותה תנוחה סטטית לאורך הספר. דוגמה אמיתית מהבדיקה: "אמא עמדה לידו" הופיעה מילה במילה בשלושה ספרים שונים מתוך חמישה. למבוגר מותר לפעול — פותח את הברז, מושיט את המטאטא, קורא מהמרפסת, צוחק, מרים את הסל: פעולה אחת משלו בכל סצנה שהוא בה, או שהוא פשוט לא בסצנה הזאת. **אבל המבוגר לא פותר את הבעיה במקום ${nm}** — הפתרון תמיד ${isGirl ? 'שלה' : 'שלו'}.`;
}

// The one-shot sample, wrapped in the sentence that frames it, so every writer
// prompt that wants it gets the SAME words.
//
// This exists because of a defect the 2026-12-03 dry run caught: the owner chose
// arm `example` — strong model + editor + sample page — but only the harness
// sent the sample. The live writer prompt in server.js wrapped law3Rules() and
// stopped there, so production was running the configuration she did NOT choose
// (the no-sample arm) while the logs and the SPEC both said otherwise. Nothing
// would have revealed it except printing the live string and reading it.
//
// Hebrew-only on purpose, and silent rather than translated when the book is not
// Hebrew: the sample IS Hebrew prose, and its whole job is to demonstrate rhythm
// and dialogue in the language being written. An invented English sample would be
// untested wording presented as an approved standard — the same mistake as a
// re-typed prompt. English is gated off upstream anyway (see
// /api/books/create), so today this never returns empty in production.
function law3SampleBlock(bookLanguage = 'he') {
  if (String(bookLanguage || 'he') !== 'he') return '';
  return `\nכך נראה עמוד שעומד בחוק 3. חקה את האופן, לא את העלילה:\n"${SAMPLE_PAGE}"\n`;
}

// buildStoryPrompt deliberately does NOT live here. The live pipeline and the
// harness each wrap law3Rules() in their own writer prompt — production has to
// carry the template skeleton, the outfit/hands field rules and the brand
// sanitiser, the harness does not. law3Rules is the shared part; a shared
// "writer prompt" would have to be one or the other and would be a lie.

// The checker's own findings, attributed to the page each one sits on — so the
// editor can be told which pages were ALREADY measured clean and left alone.
//
// Owner ruling 2026-12-10, after the minimal-change instruction still touched
// 8 of 12 pages of a book that passed every check before editing: "מאשרת לתת
// לו את מדידת חוק 3 מלפני העריכה, כדי שיידע אילו עמודים כבר נקיים."
//
// The hard part is not the listing, it is the HONESTY of the "clean" claim.
// Three of law 3's blocking clauses are measured over the whole book and carry
// no page index — emotion labels, narrator calls and present-tense narration
// are found in the twelve page texts joined together. If those were simply
// omitted, a page carrying an emotion label would be announced to the editor as
// clean and told not to touch it. That is the invisible-count failure in its
// purest form: the instruction would make the gate's own finding unfixable.
//
// So every whole-book finding is RE-LOCATED by searching the page texts for the
// exact string the finder returned, and anything that cannot be pinned to a
// page goes to `unplaced`. The "clean" list is offered ONLY when `unplaced` is
// empty. A measurement that cannot account for all of itself gets no say.
//
// Deliberately NOT included: the framing gate (it measures `imagePrompt`
// framing distribution, a field the editor is never sent and cannot change) and
// requirement 19's static adult (the prompt already tells the editor it is out
// of her hands because fixing it changes the scene).
function editorPageNotes(m, pages = []) {
  const byPage = new Map();
  const global = [];        // real findings that are about the title, not a page
  const unplaced = [];      // findings that could not be pinned to a page
  const add = (i, note) => {
    if (!Number.isInteger(i) || i < 0 || i >= pages.length) { unplaced.push(note); return; }
    if (!byPage.has(i)) byPage.set(i, []);
    byPage.get(i).push(note);
  };
  // A whole-book finding, placed by RE-RUNNING ITS OWN FINDER on each page and
  // keeping the pages that return the same value.
  //
  // Not by substring search, which was the first attempt and was wrong:
  // findNarratorCalls returns `narration "!"` — a description of what it found,
  // not text that appears anywhere in the book — so `includes` matched nothing
  // and every narrator-call failure cancelled the whole clean list. Re-running
  // the finder also survives stripDialogue, which the mark-in-narration check
  // depends on and a substring search cannot see.
  //
  // A value the per-page runs do not reproduce goes to `unplaced`. That is not
  // a theoretical branch: the whole-book run strips dialogue over the twelve
  // texts joined, so a page that opens a quote and never closes it can strip
  // differently alone than in company. When that happens the finding is
  // reported without a page and the clean list is withheld — the measurement
  // says "I cannot account for this", which is the only honest answer.
  const relocate = (finder, values, note) => {
    [...new Set(values)].forEach(v => {
      const hits = pages.map((p, i) => i).filter(i => finder(String(pages[i]?.text || '')).includes(v));
      if (!hits.length) { unplaced.push(`${note(v)} — הבודק מצא אותו על הספר כולו ולא על עמוד בודד`); return; }
      hits.forEach(i => add(i, note(v)));
    });
  };

  if (m.pages !== 12) unplaced.push(`${m.pages}/12 עמודים`);
  relocate(findEmotionLabels, m.emotion, w => `תווית רגש "${w}"`);
  relocate(findNarratorCalls, m.narrator, w => `קריאת מספר — ${w}`);
  relocate(findPresentTense, m.present,  w => `הווה בקריינות "${w}"`);
  // measureGender returns labels, not indexes. The label is built in this same
  // file as `עמ' ${i}: ...`, and a label that does not match goes to unplaced
  // rather than to a guess — so a change to that format shows up as a
  // suppressed "clean" list, not as a page wrongly declared clean.
  (m.gender?.mismatches || []).forEach(label => {
    const mm = /^עמ' (\d+):\s*(.*)$/.exec(label);
    if (mm) add(Number(mm[1]), `אי-התאמת מין — ${mm[2]}`);
    else unplaced.push(`אי-התאמת מין — ${label}`);
  });
  (m.outOfRange || []).forEach(x => add(x.i, `אורך העמוד ${x.w} מילים, מחוץ לתקן ${m.range[0]}–${m.range[1]}`));
  (m.ageLang?.tooLong || []).forEach(x => add(x.i, `משפט בן ${x.w} מילים (המותר ${m.ageLang.limits.max}): "${x.s}"`));
  (m.ageLang?.hard || []).forEach(x => add(x.i, `מילה קשה "${x.w}"`));
  (m.ageLang?.hardAmbiguous || []).forEach(x => add(x.i, `מילה שאפשר שהיא קשה "${x.w}" — שיקול דעתך`));
  // Over the limit on AVERAGE while no single sentence is over the maximum can
  // only be fixed by shortening sentences on pages that have no finding of
  // their own. It therefore cancels the clean list by construction.
  if (m.ageLang && m.ageLang.mean > m.ageLang.limits.mean) {
    unplaced.push(`ממוצע המשפט בספר ${m.ageLang.mean} > ${m.ageLang.limits.mean} — פיצול משפטים נדרש גם בעמודים שאין בהם ממצא`);
  }
  (m.pronounClarity?.hits || []).forEach(h => add(h.i, `כינוי "${h.pronoun}" שיכול להתייחס ל"${h.other}"`));
  (m.nameOpeners?.hits || []).forEach(h => add(h.i, `השם פותח שני משפטים רצופים ("${h.prev} | ${h.cur}") — פתחי את המשפט השני בכינוי`));
  (m.sounds || []).forEach(x => add(x.i, `מילת צליל חשודה "${x.w}" (${x.why})`));
  (m.namedChild?.childWord || []).forEach(x => add(x.i, `"${x.w}" במקום שם הגיבור/ה`));
  (m.namedChild?.inverted || []).forEach(x => add(x.i, `סדר מילים ספרותי — "${x.w}" לפני השם`));
  (m.rep?.dupOpenings || []).forEach(w => {
    const hits = pages.map((p, i) => i).filter(i => String(pages[i]?.text || '').trim().split(/\s+/)[0] === w);
    if (hits.length < 2) { unplaced.push(`פתיחה כפולה "${w}"`); return; }
    hits.forEach(i => add(i, `פתיחה כפולה "${w}" (גם בעמ' ${hits.filter(x => x !== i).join(', ')})`));
  });
  if (!m.title?.pass) global.push(...(m.title.reasons || []));
  if (m.quoteTitle?.ran && !m.quoteTitle.found) {
    global.push(`זווית הכותרת היא ציטוט והכותרת "${m.quoteTitle.title}" אינה נאמרת בסיפור — החליפי אותה בשורה קצרה שבאמת נאמרת בו ושמובנת לבדה על כריכה`);
  }

  const clean = pages.map((p, i) => i).filter(i => !byPage.has(i));
  return { byPage, global, unplaced, clean, trustworthy: unplaced.length === 0 };
}

// The findings block that goes into the editor prompt. Empty string when no
// measurement was handed in, so every caller that does not pass one gets
// byte-for-byte the prompt it got before this existed.
function editorFindingsBlock(m, pages, childAge) {
  if (!m) return '';
  const n = editorPageNotes(m, pages);
  const L = ['\n**מה שהבודק מצא בטקסט הזה, לפני שהגיע אליך.** זו מדידה אוטומטית, לא פסק דין.'];
  if (!n.byPage.size && !n.global.length && !n.unplaced.length) {
    L.push('  הבודק לא מצא ולו ממצא אחד בכל הספר.');
  }
  [...n.byPage.keys()].sort((a, b) => a - b).forEach(i => L.push(`  עמוד ${i}: ${n.byPage.get(i).join(' | ')}`));
  if (n.global.length)   L.push(`  הכותרת: ${n.global.join('; ')}`);
  if (n.unplaced.length) L.push(`  ממצאים שאינם תלויים בעמוד אחד: ${n.unplaced.join('; ')}`);

  if (n.trustworthy && n.clean.length) {
    L.push(`\n**העמודים שהבודק לא מצא בהם דבר: ${n.clean.join(', ')}.**`);
    // Not "never touch them". The checker is explicitly not a full judge — the
    // hard-word list is "none of the ones I know", spelling needs a reader, and
    // gender agreement blocks only where the child is certainly the subject. An
    // absolute ban here would trade one defect for another, so the three things
    // it genuinely cannot see are named, and nothing else is licence.
    L.push(`אל תיגעי בהם — אלא אם את רואה בהם דבר שהבודק אינו יודע לזהות, ואלה שלושה בלבד: שגיאת כתיב, אי-התאמת מין שהבודק אינו בטוח בה, ועברית שילד/ה בגיל ${childAge} לא יאמר/תאמר. ראית כזו — תקני אותה ואת מה שהיא גוררת. לא ראית — אל תחזירי את העמוד כלל.`);
  } else if (!n.trustworthy) {
    L.push('\n(אין רשימת "עמודים נקיים" הפעם: יש ממצא שאינו תלוי בעמוד אחד, ולכן אי אפשר להבטיח על שום עמוד שהוא נקי.)');
  }
  return L.join('\n') + '\n';
}

function buildEditorPrompt({ story, childName, childAge, childGender, bookLanguage = 'he', measurement = null }) {
  const lang = String(bookLanguage || 'he') === 'en' ? 'אנגלית' : 'עברית';
  return `את עורכת לשון של ספרי ילדים. קיבלת סיפור מוכן. **הסיפור כתוב ב${lang} — זו השפה שאת עורכת בה, ואת מחזירה אותו באותה שפה.**

${law3Rules(childAge, childGender, bookLanguage, childName)}

התפקיד שלך: לתקן את הטקסט כך שיעמוד בחוק 3 — **בלי לשנות את העלילה**. אותם אירועים, אותו סדר, אותן דמויות, אותו סוף. את מתקנת ניסוח, תחביר, כתיב, תוויות רגש, חזרתיות, קריאות מספר, זמן, אורך והתאמת מין.

בדקי במפורש, סעיף סעיף:
- כל תווית רגש הוחלפה בפעולה, בגוף או בדיבור.
- אין סימן קריאה או שאלה בקריינות — רק בדיבור.
- אין שתי פתיחות עמוד זהות, שם הילד/ה לא בכל עמוד, והשם לא פותח שני משפטים רצופים.
- כל עמוד ${wordRange(childAge)[0]}–${wordRange(childAge)[1]} מילים.
- **התאמת מין מול המין של הילד/ה (${childGender})**: כל פועל, שם תואר וכינוי, כולל דיבור של הילד/ה על עצמו/ה ופנייה אליו/ה. ודאי גם שכל דמות משנה שומרת על המין שלה בכל הספר.
- **התאמה לגיל ${childAge}** — ${ageLanguageRule(childAge)} עברי על כל מילה ושאלי: האם ילד/ה בגיל ${childAge} מבין/ה אותה? כל מילה שהתשובה עליה "לא" — החליפי במילה פשוטה שילד/ה בגיל הזה אומר/ת, **בלי לפגוע בסיפור**: אותו אירוע, אותה פעולה, רק במילים שהוא/היא מכיר/ה.
  משפט ממוצע עד ${sentenceLimits(childAge).mean} מילים, ואף משפט לא יעבור ${sentenceLimits(childAge).max}. משפט ארוך — פצלי לשניים.
- **הכותרת וכותרת המשנה**: כל אחת עד 5 מילים, חמה, בלי פסיק, בלי רשימה, בלי מספר, ובמילים שילד/ה בגיל ${childAge} מבין/ה. אם קיבלת רשימה ("עפיפון, כוכבים ועוגיות") — כתבי אחרת. **נוסחת המדף אסורה בשתי השורות**: שורה שנפתחת בשם ואחריו ו' החיבור ("${childName} והכדור") — כתבי אחרת. כותרת המשנה מוסיפה משהו שהכותרת לא אמרה — לא זהה לה, ולא נפתחת באותו שם כשהכותרת כבר נפתחת בו. אם הכותרת היא ציטוט מהסיפור — היא נשארת שורה שבאמת נאמרת בסיפור ומובנת לבדה על כריכה. שתיהן מודפסות על הכריכה.
- להוריד כל דבר שמרגיש "נכתב על ידי מכונה": כותרת-רשימה, סגירת מעגל מושלמת בכל עמוד, וספירת מספרים שחוזרת לאורך הסיפור.
- **מילות צליל**: רק כאלה שכל ילד **בשפת הסיפור** מכיר (בעברית: בום, טיק-טק, נם-נם, הופ). מילת צליל מושאלת משפה אחרת — בספר עברי "קראק", "קראנץ'" — מוחלפת בצליל מוכר בשפת הסיפור, ואם אין כזה — מתוארת במילים ("העוגייה נשברה לשניים").
- **"הילד"/"הילדה" מוחלף ב"${childName}" או בכינוי** (סעיף 17), ו**סדר מילים ספרותי מוחזר לסדר דיבור**: "עלה הילד על הגשר" → "${childName} עלה על הגשר". זה תיקון ניסוח טהור, בלי נגיעה בעלילה.

שני סעיפים חדשים **אינם בתחומך** ולכן אל תיגעי בהם, גם אם הם לא מתקיימים: סעיף 18 (הצגת דמות חדשה) וסעיף 19 (מבוגר פעיל) — שניהם דורשים שינוי במה שקורה בסצנה, וזה בדיוק הדבר שאסור לך לשנות. הם נבדקים אצל הכותב, לא אצלך. אם נראה לך שמשהו שם חסר — החזירי את הטקסט כפי שהוא.

**שינוי מינימלי — הנחייה מחייבת.** את מתקנת ומשפרת מעט, לא כותבת מחדש.
- עמוד שאין בו בעיה — אל תיגעי בו בכלל. עמוד שלא השתנה טוב מעמוד ששוכתב.
- החלפת שם ${childName} בכינוי ("היא", "הוא") מותרת **רק כשאין שום עמימות**: ${childName} עצמו/ה פעל/ה במשפט הקודם, ואף דמות אחרת לא מופיעה בו. אם במשפט הקודם מופיעה דמות אחרת — השם נשאר (סעיף 14). **כשהשם פותח שני משפטים רצופים — חובה לתקן: פתחי את המשפט השני בכינוי** (זה בדיוק המקרה שאין בו עמימות). ושני גבולות: עמוד שהשם מופיע בו — לפחות הופעה אחת של השם נשארת בו, והשם הוא מה שההורה קונה — אל תדללי אותו מעבר למה שסעיף 14 דורש.
- אל תמחקי דיאלוג, ואל תחליפי תיאור ציורי בתיאור חיוור. "לווייתן כחול כיסה את כל הקיר" לא הופך ל"היה מצויר על הקיר".
- מצאת בעיה בעמוד — תקני אותה ואת מה שהיא גוררת, ולא יותר. ניסוח שכבר תקין לא צריך שיפור.
${editorFindingsBlock(measurement, story?.pages || [], childAge)}
עמודי הסיפור:
${(story?.pages || []).map((p, i) => `  עמוד ${i}: "${String(p.text || '').trim()}"`).join('\n')}
  כותרת: "${story?.title || ''}"
  כותרת משנה: "${story?.subtitle || ''}"

החזירי JSON ובו **רק מה ששינית**, בדיוק במבנה הזה:
{"title":"<רק אם שינית>","subtitle":"<רק אם שינית>","pages":[{"i":<מספר העמוד>,"text":"<הטקסט המלא של העמוד אחרי התיקון>"}]}
עמוד שלא שינית בו אף מילה — אל תחזירי אותו כלל. לא שינית כותרת — אל תחזירי אותה. בלי שום שדה נוסף, ובאותה שפה שקיבלת.`;
}

// Applies an editor's reply that contains ONLY what it changed.
//
// Owner ruling 2026-12-10, after the controlled experiment in
// tools/debug/editor-arms.mjs: same book, same rules text, one variable — the
// payload and the return shape. Arm B (this one) ran in 49s against 153s,
// on 3,630 input tokens against 12,138 and 2,492 output against 9,950, and
// changed the text less: 20 words out / 16 in, against 31 / 34.
//
// The merge rides on mergeRepairedPages, which is already proved in both
// directions (tools/debug/repair-narrow.mjs) — every page is "asked about"
// here, because the editor may legitimately touch any of them. Everything the
// editor is no longer sent — imagePrompt, outfit, hands, coverMoment — is
// therefore structurally impossible for it to change, which is a stronger
// guarantee than mergeEditedText's "read those from the original": there is
// nothing to read from. Supreme law 1 lives in those four fields.
function mergeEditedPages(story, edited) {
  const all = (story?.pages || []).map((_, i) => i);
  const m   = mergeRepairedPages(story, edited, all);
  // A blank title means "not returned", i.e. "not changed" — never "make it
  // blank". Both are printed on the cover.
  const pick = (next, prev) => {
    const s = typeof next === 'string' ? next.trim() : '';
    return s ? next : prev;
  };
  const title    = pick(edited?.title,    story?.title);
  const subtitle = pick(edited?.subtitle, story?.subtitle);
  return {
    story: { ...m.story, title, subtitle },
    applied: m.applied,
    refused: m.refused,
    titleChanged: title !== story?.title,
    subtitleChanged: subtitle !== story?.subtitle,
  };
}

// Owner ruling 2026-12-03: hard words BLOCK — but a blocked book is not
// rewritten from scratch. The checker hands the editor the explicit list of
// words it found, by page, and she replaces ONLY those. Rewriting the whole
// story to fix "סנטר" would throw away the prose the owner chose, and the
// earlier run proved that a general instruction does not get obeyed: across
// three ages the full editor pass removed exactly one hard word each time
// (5→4, 4→3, 6→5) while changing 39-94 other words.
function buildFixWordsPrompt({ story, hard, ambiguous = [], sounds = [], tooLong = [], childAge, bookLanguage = 'he' }) {
  const lang = String(bookLanguage || 'he') === 'en' ? 'אנגלית' : 'עברית';
  const group = (items) => {
    const byPage = new Map();
    for (const h of items) {
      if (!byPage.has(h.i)) byPage.set(h.i, new Set());
      byPage.get(h.i).add(h.w);
    }
    return [...byPage.entries()].sort((a, b) => a[0] - b[0])
      .map(([i, set]) => `  עמוד ${i}: ${[...set].join(', ')}`).join('\n');
  };
  const section = (items, head) => (items.length ? `\n${head}\n${group(items)}\n` : '');
  // Over-long sentences cannot use `group`: the unit is a whole sentence, not a
  // word, and it has to be quoted verbatim so the editor splits THAT sentence
  // and is not free to go looking for long ones herself. Owner ruling
  // 2026-12-07: a long sentence gets one targeted repair round before the loud
  // stop — the same treatment hard words already get, for the same reason
  // (a general "split long sentences" line in the full editor prompt has been
  // in place all along and did not clear them).
  const longSection = (items) => {
    if (!items.length) return '';
    const lines = items
      .slice() // do not reorder the caller's array
      .sort((a, b) => a.i - b.i || b.w - a.w)
      .map(x => `  עמוד ${x.i} (${x.w} מילים): "${String(x.s).trim()}"`)
      .join('\n');
    return `\nמשפטים ארוכים מדי לגיל ${childAge} (המקסימום הוא ${sentenceLimits(childAge).max} מילים) — לפצל כל אחד לשני משפטים קצרים:\n${lines}\n`;
  };
  return `את עורכת לשון של ספרי ילדים. הסיפור כתוב ב${lang} וחוזר באותה שפה. זו משימה צרה אחת, לא עריכה.
${section(hard, `מילים שילד/ה בגיל ${childAge} לא מבין/ה — להחליף:`)}` +
`${section(ambiguous, 'מילים דו-משמעיות — להכריע לפי ההקשר בעמוד, ולהחליף **רק** אם זו המשמעות הקשה (למשל "קרצה עוגיות מן הבצק" — להחליף; "זהבי קרץ לו בעין" — להשאיר):')}` +
`${section(sounds, 'מילות צליל חשודות — מותרות רק מילות צליל שכל ילד **בשפת הסיפור** מכיר (בעברית: בום, טיק-טק, נם-נם, הופ). מילת צליל מושאלת משפה אחרת (בספר עברי: "קראק", "קראנץ\'") — להחליף בצליל מוכר בשפת הסיפור, ואם אין — לתאר במילים ("העוגייה נשברה"). אם זו בכלל לא מילת צליל אלא מילה רגילה — להשאיר אותה כפי שהיא:')}${longSection(tooLong)}
מה לעשות:
- לטפל **רק** במילים ובמשפטים שלמעלה. כל שאר הטקסט חוזר מילה במילה כפי שהוא: לא לשפר ניסוח, לא לקצר, לא להאריך, לא לשנות סדר, לא לשנות כותרת או כותרת משנה, לא לגעת בעלילה.
- **פיצול משפט ארוך**: אותו אירוע, אותן מילים כמעט, רק נקודה באמצע. לא לקצר על ידי השמטת מה שקורה, ולא להוסיף מילים חדשות.
  לא טוב: לזרוק חצי מהמשפט.
  טוב: "נועם לקח את הדלי, הלך אל הברז ומילא אותו במים" → "נועם לקח את הדלי. הוא הלך אל הברז ומילא אותו במים."
  שני החלקים נבדקים שוב באותה בדיקה, ולכן גם הם צריכים להיות מתחת ל${sentenceLimits(childAge).max} מילים.
  **הפיצול לא פותח משפט ב"הוא"/"היא" כשבמשפט שלפניו פעלה דמות אחרת** — שם הילד/ה חוזר במקום הכינוי.
- **כשמחליפים מילה קשה — מפשטים את כל המשפט, לא מחליפים מילה בתיאור ארוך.** זה הכלל המרכזי כאן.
  לא טוב: "סליל" → "הקרטון שעליו היה החוט".
  טוב: "הוא החזיק את החוט חזק בשתי ידיים".
  המשפט אחרי ההחלפה צריך להישמע כמו משפט שילד/ה בגיל ${childAge} אומר/ת, לא כמו הסבר.
- ${ageLanguageRule(childAge)}
- **המילה שתבחרי נבדקת באותה בדיקה.** אסור להחליף מילה קשה במילה קשה אחרת: "רידדה" → "שיטחה" נפסל בדיוק כמו המקור. התחליף הוא מילה שילד/ה בגיל ${childAge} משתמש/ת בה — "לחצה", "פתחה", "חתכה", "עשב", "קפץ", "אף".
- אורך העמוד נשאר ${wordRange(childAge)[0]}–${wordRange(childAge)[1]} מילים, ואף משפט לא עובר ${sentenceLimits(childAge).max} מילים.

העמודים שצריך לתקן, וטקסט מלא של כל אחד מהם:
${askedPages(story, pageIndexes({ hard, ambiguous, sounds, tooLong }))}

החזירי JSON בלבד, בדיוק במבנה הזה, ובו **רק העמודים שלמעלה**:
{"pages":[{"i":<מספר העמוד>,"text":"<הטקסט המלא של העמוד אחרי התיקון>"}]}
לא להחזיר עמודים אחרים, לא כותרת, לא כותרת משנה, ולא שום שדה נוסף.`;
}

// The page indexes any of the four findings touch, in order, without repeats.
function pageIndexes({ hard = [], ambiguous = [], sounds = [], tooLong = [] }) {
  const all = [...hard, ...ambiguous, ...sounds, ...tooLong]
    .map(x => Number(x?.i))
    .filter(Number.isInteger);
  return [...new Set(all)].sort((a, b) => a - b);
}

// The pages the repair round is allowed to see — the full text of each page
// that has a finding on it, and nothing else.
//
// Owner ruling 2026-12-10: "שולחים את המשפט + טקסט העמוד שלו בלבד". The whole
// page goes, not the bare sentence, because a word is replaced against the
// sentences around it and a split sentence must not start with a pronoun the
// previous sentence makes ambiguous — both of which are judged on the page.
//
// What it replaces: `JSON.stringify(story, null, 1)`, i.e. the entire book —
// twelve imagePrompts, twelve scene fields, outfit, hands, coverMoment, the
// scene plan. Measured on the stored books: text is ~11% of that JSON. The
// model was being asked to re-type the other 89% under an instruction not to
// change it, and it was paid for by the second. The two repair rounds of book
// fb75a10a emitted 4,317 and 4,421 output tokens to change a 163-character
// sentence — about 85 tokens per token that needed changing — with reasoning
// token counts of 15 and 45, which is the proof that almost all of it was
// transcription and not thought.
function askedPages(story, indexes) {
  const pages = story?.pages || [];
  return indexes
    .map(i => `  עמוד ${i}: "${String(pages[i]?.text || '').trim()}"`)
    .join('\n');
}

// The repair round's answer, merged back. Owner ruling 2026-12-10.
//
// It takes the indexes we ASKED about and refuses anything else, because the
// narrow prompt's whole safety argument is that one page cannot be damaged
// while another is being fixed: a page we did not ask about is not merged, a
// page returned twice is not merged, and an empty text is not merged. The
// fields the old round could silently rewrite — title, subtitle, imagePrompt,
// outfit, hands, coverMoment — are no longer in the model's hands at all,
// because they are no longer in its prompt.
//
// Returns the lists rather than booleans so the caller can SAY what happened.
// `missing` is the honest one: a page we asked about and did not get back keeps
// its old text, and the checker that runs next will find the same fault again.
function mergeRepairedPages(story, repaired, askedIndexes) {
  const asked = new Set(askedIndexes);
  const got   = Array.isArray(repaired?.pages) ? repaired.pages : [];
  const refused = [];
  const byIndex = new Map();
  for (const p of got) {
    const i    = Number(p?.i);
    const text = typeof p?.text === 'string' ? p.text.trim() : '';
    if (!Number.isInteger(i) || !asked.has(i)) { refused.push(`i=${JSON.stringify(p?.i)} was not asked about`); continue; }
    if (!text)                                 { refused.push(`page ${i} came back empty`); continue; }
    if (byIndex.has(i))                        { refused.push(`page ${i} came back twice`); continue; }
    byIndex.set(i, text);
  }
  const applied = [];
  const pages = (story?.pages || []).map((p, i) => {
    if (!byIndex.has(i)) return p;
    applied.push(i);
    return { ...p, text: byIndex.get(i) };
  });
  return {
    story: { ...story, pages },
    applied,
    refused,
    missing: [...asked].filter(i => !byIndex.has(i)),
  };
}

export {
  // measurement
  measure, law3Failures, mergeEditedText, mergeEditedPages, mergeRepairedPages, pageIndexes, formatMeasurement, measureAgeLanguage, measureTitle, measureQuoteTitle, measureGender,
  measureFraming, measureRepetition, findEmotionLabels, findNarratorCalls,
  findPresentTense, findAmbiguousTense, findSoundWords, worstSceneOverlap,
  measurePronounClarity, measureNameOpeners, measureNamedChild,
  diffWords, splitSentences,
  // thresholds
  wordRange, sentenceLimits, ageLanguageRule, HARD_LEVELS,
  // prompts
  law3Rules, law3SampleBlock, buildEditorPrompt, buildFixWordsPrompt, SAMPLE_PAGE,
  editorPageNotes, editorFindingsBlock,
};
