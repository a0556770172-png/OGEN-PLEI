// שליחת SMS דרך ה-API החדש של ימות המשיח (rest.yemot.co.il). נבדק מול השרת שלהם 18.12.2026:
// - כל הקריאות עם Authorization: Bearer <מפתח>.
// - GET /switches/search מחזיר את המערכות בחשבון ({ data: { items: [{ id, number, name }] } }).
// - פעולות על מערכת (/switch/...) צריכות כותרת switch-id = ה-id (UUID) של המערכת.
// - POST /switch/SendSms (טופס) עם phones, message -> { responseStatus: "OK", sendCount, Billing }.
// - GET /switch/GetSession -> units = יחידות *טלפון* (לא SMS!).
// - GET /switch/GetCustomerSmsTransactions -> rows[0].newBalance = יתרת יחידות ה-SMS האמיתית.
// חיוב (נראה בתנועות): יחידת SMS אחת לכל חלק של 70 תווים (SMS בעברית = Unicode).
//
// הגדרות (רק בשרת, ב-.env.local - לעולם לא בקוד, הריפו ציבורי):
//   YEMOT_API_KEY        - המפתח (yk_live_...)
//   YEMOT_SYSTEM_NUMBER  - מספר המערכת שממנה שולחים (למשל 0779710667). או YEMOT_SWITCH_ID ישירות.
//   ADMIN_ALERT_PHONE    - הטלפון של המנהל. אפשר כמה מספרים מופרדים בפסיק.

const API = "https://rest.yemot.co.il/api/v1";
export const SMS_SEGMENT = 70;
export const SMS_UNITS_PER_SEGMENT = 1;

let cachedSwitch: string | null = null;

export class SmsError extends Error {}

export function smsSegments(text: string): number {
  return Math.max(1, Math.ceil([...text].length / SMS_SEGMENT));
}

export function normalizeIsraeliPhone(phone: string): string | null {
  let p = (phone || "").replace(/\D/g, "");
  if (p.startsWith("972")) p = "0" + p.slice(3);
  return /^0\d{8,9}$/.test(p) ? p : null;
}

export function adminAlertPhones(): string[] {
  return (process.env.ADMIN_ALERT_PHONE || "")
    .split(/[,;\s]+/)
    .map(normalizeIsraeliPhone)
    .filter((p): p is string => !!p);
}

export function smsConfigured(): boolean {
  return !!process.env.YEMOT_API_KEY && adminAlertPhones().length > 0 &&
    !!(process.env.YEMOT_SWITCH_ID || process.env.YEMOT_SYSTEM_NUMBER);
}

function authHeader(): Record<string, string> {
  const key = process.env.YEMOT_API_KEY;
  if (!key) throw new SmsError("חסר YEMOT_API_KEY בשרת");
  return { Authorization: "Bearer " + key };
}

async function switchId(): Promise<string> {
  if (cachedSwitch) return cachedSwitch;
  if (process.env.YEMOT_SWITCH_ID) return (cachedSwitch = process.env.YEMOT_SWITCH_ID);
  const wanted = normalizeIsraeliPhone(process.env.YEMOT_SYSTEM_NUMBER || "");
  const r = await fetch(API + "/switches/search", { headers: authHeader(), signal: AbortSignal.timeout(15_000), cache: "no-store" });
  const d: any = await r.json().catch(() => ({}));
  const items: any[] = d?.data?.items ?? [];
  const hit = items.find((i) => normalizeIsraeliPhone(String(i.number)) === wanted);
  if (!hit) throw new SmsError("מערכת ימות המשיח לא נמצאה בחשבון");
  return (cachedSwitch = String(hit.id));
}

// מחזיר את מספר היחידות שחויבו. זורק SmsError עם הסבר בעברית כשנכשל.
export async function sendSms(phones: string[], message: string): Promise<number> {
  if (phones.length === 0) throw new SmsError("לא הוגדר טלפון למנהל (ADMIN_ALERT_PHONE)");
  const headers = { ...authHeader(), "switch-id": await switchId() };
  const body = new URLSearchParams({ phones: phones.join(":"), message, sendFlashMessage: "0" });
  let r: Response;
  try {
    r = await fetch(API + "/switch/SendSms", { method: "POST", headers, body, signal: AbortSignal.timeout(30_000), cache: "no-store" });
  } catch {
    throw new SmsError("אין חיבור לימות המשיח");
  }
  const d: any = await r.json().catch(() => ({}));
  if (r.status !== 200 || d?.responseStatus !== "OK") {
    const msg = String(d?.message || d?.error?.message || `HTTP ${r.status}`);
    throw new SmsError(/unit|יחיד|credit|balance/i.test(msg) ? "אין מספיק יחידות SMS בימות המשיח" : msg.slice(0, 200));
  }
  if (!d.sendCount) throw new SmsError("ימות המשיח לא שלחו (ייתכן שאין יחידות SMS)");
  return Number(d.Billing) || 0;
}

export async function smsBalance(): Promise<number | null> {
  try {
    const r = await fetch(API + "/switch/GetCustomerSmsTransactions", {
      headers: { ...authHeader(), "switch-id": await switchId() },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store"
    });
    const d: any = await r.json();
    const bal = Number(d?.rows?.[0]?.newBalance);
    return Number.isFinite(bal) ? bal : null;
  } catch {
    return null;
  }
}
