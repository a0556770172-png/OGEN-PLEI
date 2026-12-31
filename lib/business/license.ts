// פורמט מפתחות ההפעלה, והטקסט המוכן שהמפתח נותן לסוכן ה-AI שלו.
// ה-hash באפליקציה: SHA-256 של המפתח אחרי הסרת רווחים מהקצוות והמרה לאותיות גדולות, ב-hex קטן.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function randomChar(): string {
  // דוחים בתים שהיו מטים את ההתפלגות (248 = 31 * 8)
  const b = new Uint8Array(1);
  do crypto.getRandomValues(b); while (b[0] >= 248);
  return ALPHABET[b[0] % 31];
}

export function generateKeys(count: number): string[] {
  const out = new Set<string>();
  const group = () => Array.from({ length: 5 }, randomChar).join("");
  while (out.size < count) out.add(`OGK-${group()}-${group()}-${group()}`);
  return [...out];
}

export async function hashKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key.trim().toUpperCase()));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function hashesFile(keys: string[]): Promise<string> {
  return JSON.stringify({ version: 1, algorithm: "sha256", hashes: await Promise.all(keys.map(hashKey)) }, null, 1);
}

export const AGENT_PROMPT = `המשימה: להוסיף לאפליקציה שלי מסך הפעלה עם מפתח חד-פעמי. האפליקציה נמכרת בחנות "עוגן פליי". הקונה משלם באתר, האתר נותן לו מפתח, והוא מקליד אותו באפליקציה פעם אחת.

מה יש לך:
- הקובץ license_hashes.json. צרף אותו לאפליקציה (באנדרואיד: app/src/main/assets/license_hashes.json).
- המבנה שלו: {"version":1,"algorithm":"sha256","hashes":["<64 תווי hex קטנים>", ...]}
- הקובץ מכיל רק hash של כל מפתח. אסור לשים בקוד או באפליקציה את רשימת המפתחות עצמם.

פורמט המפתח: OGK-XXXXX-XXXXX-XXXXX (אותיות אנגליות גדולות וספרות).

איך בודקים מפתח:
1. הסר רווחים מתחילת הטקסט ומסופו, והפוך לאותיות גדולות.
2. חשב SHA-256 של הטקסט ב-UTF-8, וכתוב אותו כ-hex באותיות קטנות.
3. אם התוצאה נמצאת במערך hashes, המפתח תקין.

מה לבנות:
1. בכל פתיחה, אם האפליקציה לא הופעלה, הצג מסך הפעלה במקום המסך הראשי. אי אפשר לעקוף אותו בכפתור חזרה, בקישור או בפתיחת מסך אחר.
2. במסך: שם האפליקציה, שדה להקלדת מפתח (משמאל לימין), כפתור "הפעלה", וכפתור "לרכישה בעוגן פליי" שפותח את עמוד האפליקציה: <הדבק כאן את הקישור לעמוד האפליקציה בעוגן פליי>
3. מפתח שגוי: הצג "המפתח לא נכון. בדקו שהעתקתם את כולו". אחרי 5 ניסיונות שגויים, המתן 30 שניות.
4. מפתח תקין: שמור את ה-hash שלו באחסון מוצפן (באנדרואיד: EncryptedSharedPreferences או Android Keystore) ועבור למסך הראשי. מעכשיו האפליקציה נפתחת רגיל, גם בלי אינטרנט.
5. בכל פתיחה בדוק שה-hash השמור עדיין נמצא ברשימה.
6. בעדכון גרסה: אל תסיר hashes ישנים, אחרת קונים קיימים יינעלו. מוסיפים רק חדשים.
7. הטקסטים בעברית, מימין לשמאל.

בסיום בדוק: מפתח נכון, מפתח שגוי, אותיות קטנות, רווחים מיותרים, סגירה ופתיחה מחדש, ומצב בלי אינטרנט.`;
