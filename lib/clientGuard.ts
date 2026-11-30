// שומר הלקוחות: מי רשאי להציג את האתר.
//
//   • דפדפנים רגילים - תמיד.
//   • האפליקציה והתוכנות הרשמיות - מזדהות בעוגייה חתומה (ogen_client).
//   • כל אפליקציה אחרת שמציגה את האתר בתוכה (WebView) - נחסמת.
//
// הגבלות שחשוב להכיר: את מפתח החתימה אפשר לחלץ מתוך האפליקציה, וכותרות אפשר לזייף, ולכן זו
// הגנה נגד עטיפות ולא נגד תוקף נחוש. השער חל על דפי האתר (middleware), לא על נתיבי /api.
//
// משתני סביבה בשרת:
//   OGEN_CLIENT_SECRET    - המפתח המשותף עם האפליקציות הרשמיות
//   OGEN_CLIENT_GUARD     - off / log (ברירת מחדל: רק רושם ביומן מה היה נחסם) / enforce (חוסם)
//   OGEN_ALLOWED_PACKAGES - דפדפנים שבנויים על WebView ורוצים לאשר, שמות חבילה מופרדים בפסיק

export const CLIENT_COOKIE = "ogen_client";

/** נחסמים תמיד, בכל מצב. שמות חבילה מדויקים. */
// אותה רשימה מוגדרת גם ב-nginx (deploy/nginx/block-unofficial-apps.sh), שחוסם גם דפים שמורים ו-/api
const BLOCKED_PACKAGES: string[] = ["com.ayala.ogenplay"];

const PLATFORMS = ["android", "desktop"];
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const reported = new Set<string>();

function hex(buffer: ArrayBuffer) {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** הפורמט: v1.<פלטפורמה>.<זמן בשניות>.<HMAC-SHA256 של שלושת החלקים הראשונים> */
export async function isOfficialClient(token: string | undefined, secret: string | undefined): Promise<boolean> {
  if (!token || !secret) return false;
  const [version, platform, time, signature, extra] = token.split(".");
  if (version !== "v1" || !PLATFORMS.includes(platform) || !signature || extra !== undefined) return false;
  if (!(Math.abs(Date.now() / 1000 - Number(time)) <= MAX_AGE_SECONDS)) return false;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, encoder.encode(`v1.${platform}.${time}`)));
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

/** שם החבילה שאפליקציה עוטפת שולחת ב-X-Requested-With (ריק לדפדפן רגיל ולבקשות XHR). */
function packageName(headers: Headers) {
  const value = headers.get("x-requested-with") ?? "";
  return /^[a-z][\w]*(\.[\w]+)+$/i.test(value) ? value : "";
}

function isEmbeddedView(headers: Headers) {
  const userAgent = headers.get("user-agent") ?? "";
  return /;\s*wv\)/.test(userAgent) || userAgent.includes("OgenPlayApp/") || packageName(headers) !== "";
}

export async function shouldBlockClient(headers: Headers, token: string | undefined): Promise<boolean> {
  const pkg = packageName(headers);
  if (pkg && BLOCKED_PACKAGES.includes(pkg)) return true;

  const mode = process.env.OGEN_CLIENT_GUARD || "log";
  if (mode === "off" || !isEmbeddedView(headers)) return false;
  const allowed = (process.env.OGEN_ALLOWED_PACKAGES ?? "").split(",").map((s) => s.trim());
  if (pkg && allowed.includes(pkg)) return false;

  const secret = process.env.OGEN_CLIENT_SECRET;
  if (await isOfficialClient(token, secret)) return false;

  const userAgent = (headers.get("user-agent") ?? "").slice(0, 250);
  const id = `${pkg}|${userAgent}`;
  if (reported.size < 500 && !reported.has(id)) {
    reported.add(id);
    console.warn(`[client-guard] unofficial embedded client: package="${pkg}" ua="${userAgent}"`);
  }
  // בלי מפתח בשרת אי אפשר לזהות את האפליקציה הרשמית - לא חוסמים, כדי לא לנעול אותה בחוץ
  return mode === "enforce" && !!secret;
}

export function blockedClientPage(): string {
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>אפליקציה לא רשמית</title></head>
<body style="margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;box-sizing:border-box;text-align:center;background:#0a0b10;color:#f3f4f6;font-family:sans-serif">
<h1>האפליקציה הזו אינה רשמית</h1>
<p>אפשר להיכנס לעוגן פליי מהדפדפן או מהאפליקציה הרשמית בלבד.</p>
<p>להורדת האפליקציה הרשמית, הקלידו בדפדפן:</p>
<p dir="ltr" style="font-size:20px;font-weight:bold">ogenplay.com/app/ogenplay.apk</p>
</body></html>`;
}
