// Two-direction proof for the pixel-similarity instrument — owner item 4,
// 2026-12-13. Free: sharp only, no model call, no network, no DB.
//
//   node tools/debug/imagesim-proof.mjs            (synthetic only)
//   node tools/debug/imagesim-proof.mjs <bookId8>  (also the real book, cached)
//
// WHY THIS FILE EXISTS, and it is not the usual reason. The instrument reported
// NOTHING on book 58ed6731 — the book she stopped on, where she named four
// groups of look-alike pages by eye. A silent instrument has exactly two
// explanations and they are opposite: either it is broken, or it is telling the
// truth and those pages are not alike in the way it measures.
//
// So the silence has to be earned. Section 1 builds pairs whose answer is known
// in advance — the same image twice, the same image mirrored, the same image
// re-encoded, the same image slightly cropped — and demands the instrument
// screams. Section 2 demands it stays quiet on pairs that genuinely differ.
// Only after both does section 3 report what it found in her book, and the
// silence there means something.
import sharp from "/Users/lilybendavid/node_modules/sharp/dist/index.cjs";
import fs from "fs";
import path from "path";
import { fingerprint, comparePair, allPairs, MARK } from "./_imagesim.mjs";

let fails = 0;
const ok = (c, msg) => { console.log(`  ${c ? "✓" : "✗"} ${msg}`); if (!c) fails++; };

// Two synthetic 400×600 illustrations, built from flat shapes so no decoder,
// no model and no network is involved and the file runs anywhere.
const svg = (bg, shapes) => Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600">` +
  `<rect width="400" height="600" fill="${bg}"/>${shapes}</svg>`);
const A = svg("#e8dff5", `<ellipse cx="120" cy="330" rx="100" ry="70" fill="#9b6fc4"/>
  <circle cx="300" cy="150" r="55" fill="#f0c674"/><rect x="40" y="500" width="320" height="60" fill="#7aa87a"/>`);
const B = svg("#1e2a3a", `<rect x="200" y="60" width="160" height="420" fill="#c43b3b"/>
  <circle cx="90" cy="520" r="70" fill="#eeeeee"/>`);

const png = b => sharp(b).png().toBuffer();
const fp = async b => fingerprint(await png(b));

const a = await fp(A);
const aAgain = await fp(A);
const aMirror = await fingerprint(await sharp(await png(A)).flop().png().toBuffer());
const aJpeg = await fingerprint(await sharp(await png(A)).jpeg({ quality: 55 }).toBuffer());
const aCrop = await fingerprint(await sharp(await png(A))
  .extract({ left: 12, top: 18, width: 376, height: 564 }).resize(400, 600).png().toBuffer());
const b = await fp(B);

console.log("── 1. הכיוון הראשון: כשזו באמת אותה תמונה, המכשיר חייב לצעוק ──");
const same = comparePair(a, aAgain);
ok(same.structure === 0 && same.tone === 0 && same.colour === 0,
  `אותה תמונה פעמיים → מבנה ${same.structure}, אור ${same.tone}, צבע ${same.colour} — אפס בשלושתם`);

const mir = comparePair(a, aMirror);
// Not 0, and it should not be: 9 sample columns do not divide 400 pixels evenly,
// so the resampling kernel is not perfectly symmetric and a true mirror lands a
// bit or two off. Asserting ===0 here would be asserting a property of sharp's
// resizer, not of this instrument.
ok(mir.structure <= 3 && mir.tone <= 3 && mir.colour <= 3,
  `תמונת ראי → מבנה ${mir.structure}, אור ${mir.tone}, צבע ${mir.colour} — אפס עד כדי רעש דגימה`);
ok(mir.structure <= MARK.absStructure,
  `ותמונת ראי נתפסת מתחת לרצפה המוחלטת (${MARK.absStructure})`);
// The discriminating one: what the SAME pair scores without the mirror arm. A
// flip inverts every left-brighter-than-right comparison a difference hash
// makes, so a mirrored copy reads as unrelated or worse. Not hypothetical — the
// first version of this instrument scored her cover-with-page-8 pair at 45, the
// worst of all 78 pairs, and that number is what sent me to look at the images.
const naive = (() => { let n = 0; for (let i = 0; i < 64; i++) if (a.structure[i] !== aMirror.structure[i]) n++; return n; })();
ok(naive >= 30 && naive >= mir.structure + 25,
  `ובלי זרוע הראי אותה תמונה בדיוק הייתה מקבלת ${naive} מתוך 64 במקום ${mir.structure} — ` +
  `${naive} הוא מה שמקבלות שתי תמונות ללא קשר`);

const jp = comparePair(a, aJpeg);
ok(jp.structure <= MARK.absStructure, `דחיסת JPEG באיכות 55 לא מזיזה את המדידה → מבנה ${jp.structure}`);
const cr = comparePair(a, aCrop);
ok(cr.structure <= MARK.absStructure, `חיתוך של 3% לא מזיז את המדידה → מבנה ${cr.structure}`);
console.log("");

console.log("── 2. הכיוון השני: כששתי התמונות באמת שונות, המכשיר חייב לשתוק ──");
const diff = comparePair(a, b);
ok(diff.structure > MARK.absStructure,
  `שתי תמונות שונות → מבנה ${diff.structure}, הרבה מעל הרצפה (${MARK.absStructure})`);
ok(diff.tone > 40 && diff.colour > 40, `וגם האור (${diff.tone}) והצבע (${diff.colour}) רחוקים`);
console.log("");

console.log("── 3. הרצפה המוחלטת עובדת גם כשאין פיזור ──");
// A z-score alone cannot find an outlier in a book that is uniformly duplicated:
// if everything is identical the spread is zero and nothing stands out. The
// absolute floor is what covers that, and here is the case that needs it.
const all = allPairs(Array.from({ length: 6 }, () => ({ fp: a })));
ok(all.length === 15 && all.every(p => p.marked),
  `ספר של 6 עותקים זהים → כל ${all.length} הזוגות מסומנים, למרות ש-z הוא 0 בכולם`);
const mixed = allPairs([{ fp: a }, { fp: aMirror }, { fp: b }]);
ok(mixed.find(p => p.i === 0 && p.j === 1).marked, "ובספר קטן מדי ל-z, הראי עדיין נתפס ברצפה");
ok(!mixed.find(p => p.i === 0 && p.j === 2).marked, "והזוג השונה לא");
console.log("");

// ── 4. the real book ──────────────────────────────────────────────────────────
const id8 = process.argv[2];
if (id8) {
  const CACHE = `${process.env.HOME}/Documents/lifebook-books/imagesim-cache/${id8}`;
  if (!fs.existsSync(CACHE)) {
    console.log(`(אין מטמון ל-${id8} — הרץ קודם imagesim-calibrate.mjs)`);
  } else {
    console.log(`── 4. ומה הוא אומר על ספר ${id8}, שבו היא סימנה ארבע קבוצות בעין ──`);
    const files = fs.readdirSync(CACHE).filter(f => /\.jpg$/.test(f));
    const key = f => f === "cover.jpg" ? "c" : Number(f.match(/\d+/)[0]);
    const items = [];
    for (const f of files.sort((x, y) => (x === "cover.jpg" ? -1 : y === "cover.jpg" ? 1 : key(x) - key(y))))
      items.push({ key: key(f), fp: await fingerprint(fs.readFileSync(path.join(CACHE, f))) });

    const HERS = [["c", 8], [9, 10, 11], [3, 5], [0, 2, 6]];
    const hers = new Set();
    for (const g of HERS) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) hers.add(`${g[i]}~${g[j]}`);

    const pairs = allPairs(items).sort((x, y) => y.z - x.z);
    const isHers = p => hers.has(`${items[p.i].key}~${items[p.j].key}`) || hers.has(`${items[p.j].key}~${items[p.i].key}`);
    const ranks = pairs.map((p, i) => isHers(p) ? i + 1 : null).filter(Boolean);
    const meanRank = ranks.reduce((x, y) => x + y, 0) / ranks.length;
    const chance = (pairs.length + 1) / 2;

    ok(pairs.filter(p => p.marked).length === 0,
      `המכשיר לא מסמן אף אחד מ-${pairs.length} הזוגות`);
    // THE FINDING, stated as an assertion so it cannot quietly stop being true.
    // If a later change makes her pairs rank near the top, this line fails and
    // forces someone to read the conclusion again instead of inheriting it.
    ok(meanRank > chance,
      `ושמונת הזוגות שהיא סימנה מדורגים בממוצע #${meanRank.toFixed(1)} מתוך ${pairs.length} — ` +
      `גרוע מ-#${chance.toFixed(1)} שהיא ההגרלה. דירוגיהם: ${ranks.map(r => `#${r}`).join(" ")}`);
    console.log(`\n  המסקנה: מה שהיא ראתה אינו דמיון פיקסלים. ארבע הקבוצות הן אותו צוות`);
    console.log(`  באותה תצורה עושה אותו דבר — בחדרים שונים, בקומפוזיציות שונות, בצבעים שונים.`);
    console.log(`  זה נמדד במילים (הפעולה, מי בפריים, ההעמדה, החפץ המרכזי, רצף המקום) ולא בפיקסלים.`);
    console.log(`  המכשיר הזה נשאר בשביל מה שהוא כן תופס, וסעיף 1 מוכיח שהוא תופס: כפילות`);
    console.log(`  אמיתית או תמונת ראי. זה לא קרה בספר הזה — ולכן הוא שותק, ובצדק.`);
  }
}

console.log("");
console.log(fails === 0 ? "✓ המכשיר הוכח בשני הכיוונים" : `✗ ${fails} בדיקות נכשלו`);
process.exit(fails === 0 ? 0 : 1);
