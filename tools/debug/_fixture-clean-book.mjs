// A twelve-page Hebrew book that MEASURES CLEAN under law 3 for a girl of 5.
//
// Written by hand for one purpose: the "pages the checker found nothing in"
// list can only be tested against a book that really has nothing in it. Every
// other fixture in tools/debug is three toy pages, which fails on page count,
// page length and duplicate openings all at once — so it can prove the merge
// but cannot prove the attribution.
//
// It is NOT a style model and must not be copied into a prompt as a sample:
// SAMPLE_PAGE in law3.js is the approved sample. This is test furniture.
//
// Its own cleanliness is asserted by the test that imports it, not assumed
// here — a fixture that claims to be clean without being measured is the same
// mistake as a count that cannot fail.
export const CHILD = { childName: "מאיה", childAge: "5", childGender: "בת", bookLanguage: "he" };

const P = [
  "מאיה פתחה את הדלת של המרפסת. אוויר קר נגע בלחיים שלה. היא לבשה מעיל אדום וסגרה את הכפתור העליון. בחצר למטה עמד עץ אחד, ועליו ציפור קטנה עם נוצות חומות.",
  "הציפור הטתה את הראש לצד אחד. מאיה עמדה בלי לזוז. אצבעות הרגליים שלה התכרבלו בתוך הנעליים. היא לחשה לעצמה שלוש מילים, והציפור לא עפה משם.",
  "למטה בחצר עבר שביל אבנים. מאיה ירדה שתים עשרה מדרגות, אחת אחת, ויד אחת על המעקה. כל מדרגה השמיעה קול אחר. בסוף השביל חיכה שער עץ עם בריח.",
  "הבריח היה גבוה ממאיה. היא עמדה על קצות האצבעות ומשכה אותו הצידה. השער נפתח לאט וגרד על האבנים. מצד שני של השער התחיל שדה עם עשב ארוך עד הברכיים.",
  "בשדה הלכה מאיה בשביל צר. העשב נגע בקצה המעיל שלה. ציפור אחת עפה מעל הראש שלה ונחה על גדר. מאיה הלכה אחריה והחזיקה את הכפתור של המעיל ביד אחת.",
  "סבתא חנה ישבה על ספסל בקצה השדה. היא קילפה תפוח עם סכין קטנה. הקליפה ירדה בספירלה אחת ארוכה. סבתא חנה הושיטה לה חצי תפוח ואמרה: אני אוהבת את הבוקר הזה.",
  "הן אכלו את התפוח בשתיקה. מאיה בעטה באבן קטנה וראתה אותה מתגלגלת. סבתא חנה הצביעה על הגדר ואמרה: שם נולדו שלושה גוזלים. מאיה קמה מהספסל והלכה לראות אותם.",
  "על הגדר היה קן מענפים דקים. שלושה גוזלים פתחו מקורים צהובים בלי קול. מאיה כרעה על הברכיים והביטה בהם מקרוב. היא לא נגעה בקן, כי סבתא חנה ביקשה ממנה.",
  "האמא החומה חזרה אל הקן עם תולעת. היא האכילה את הגוזל הראשון, אחר כך את השני. מאיה ספרה אותם בשקט ושמרה את היד שלה מאחורי הגב. השמש עלתה מעל העץ.",
  "אחרי זמן מה קמה מאיה מהברכיים. המכנסיים שלה נרטבו מהטל. היא ניגבה אותם בכף היד ולא אמרה כלום. סבתא חנה קראה לה מהספסל, ושתיהן הלכו חזרה בשביל הצר.",
  "בדרך חזרה החזיקה מאיה את היד של סבתא חנה. העשב היה נמוך יותר עכשיו, כי הן דרכו עליו פעמיים. השער נשאר פתוח איך שהוא היה. מאיה סגרה אותו אחריהן.",
  "אחר כך טיפסה מאיה בחזרה על המדרגות. היא הסירה את המעיל האדום ותלתה אותו על הקרס. מהמרפסת היא ראתה את העץ ואת הקן הקטן. הציפור החומה עמדה שם ושמרה.",
];

// Explicit rather than cycled: a four-way cycle over twelve pages gives three
// close-ups, and the framing gate caps them at two.
const FRAMING = [
  "wide establishing shot", "medium shot", "full-body shot", "wide establishing shot",
  "full-body shot", "medium shot", "close-up", "medium shot",
  "close-up", "full-body shot", "medium shot", "wide establishing shot",
];

export const CLEAN_BOOK = {
  title: "מאיה והקן שבגדר",
  subtitle: "בוקר אחד קר",
  coverMoment: "standing on a balcony in a red coat, looking down at a tree",
  outfit: "a red buttoned coat over a grey jumper",
  pages: P.map((text, i) => ({
    text,
    imagePrompt: FRAMING[i] + ", a garden in the early morning",
    hands: "nothing",
  })),
};
