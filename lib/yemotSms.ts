// שליחת SMS דרך ה-API החדש של ימות המשיח (rest.yemot.co.il). נבדק מול השרת שלהם 18.12.2026:
// - כל הקריאות עם Authorization: Bearer <מפתח>.
// - GET /switches/search מחזיר את המערכות בחשבון ({ data: { items: [{ id, number, name }] } }).
// - פעולות על מערכת (/switch/...) צריכות כותרת switch-id = ה-id (UUID) של המערכת.
// - POST /switch/SendSms (טופס) עם phones, message -> { responseStatus: "OK", sendCount, Billing }.
// - GET /switch/GetSession -> units = יחידות *טלפון* (לא SMS!).
// - GET /switch/GetCustomerSmsTransactions -> rows[0].newBalance = יתרת יחידות ה-SMS האמיתית.
// חיוב (נראה בתנועות): יחידת SMS אחת לכל חלק של 70 תווים (SMS בעברית = Unicode).
//
// הגדרות - לעולם לא בקוד (הריפו ציבורי). שני מקורות, הראשון גובר:
//   1. .env.local בשרת: YEMOT_API_KEY, YEMOT_SYSTEM_NUMBER (או YEMOT_SWITCH_ID), ADMIN_ALERT_PHONE
//   2. טבלת private_settings (מיגרציה 0095) - נשמרת מלוח המנהל, טאב "התראות מהצוות".
import { createAdminSupabase } from "@/lib/supabase/admin";
import { memo } from "@/lib/memo";

const API = "https://rest.yemot.co.il/api/v1";
export const SMS_SEGMENT = 70;
export const SMS_UNITS_PER_SEGMENT = 1;
export const PRIVATE_KEYS = ["yemot_api_key", "yemot_system_number", "admin_alert_phone"] as const;

export class SmsError extends Error {}
// הבקשה יצאה ולא חזרה תשובה: ייתכן שההודעה נשלחה, ולכן לא שולחים שוב אוטומטית.
export class SmsUnknownError extends SmsError {}

export interface SmsConfig {
  apiKey: string;
  systemNumber: string;
  switchId: string;
  phones: string[];
  source: "env" | "db" | "none";
}

export function smsSegments(text: string): number {
  return Math.max(1, Math.ceil([...text].length / SMS_SEGMENT));
}

export function normalizeIsraeliPhone(phone: string): string | null {
  let p = (phone || "").replace(/\D/g, "");
  if (p.startsWith("972")) p = "0" + p.slice(3);
  return /^0\d{8,9}$/.test(p) ? p : null;
}

export function parsePhones(raw: string): string[] {
  return (raw || "").split(/[,;\s]+/).map(normalizeIsraeliPhone).filter((p): p is string => !!p);
}

export function clearSmsConfigCache() {
  cfgCacheBust++;
}
let cfgCacheBust = 0;

async function loadDbSettings(): Promise<Record<string, string>> {
  const { data } = await createAdminSupabase().from("private_settings").select("key, value").in("key", PRIVATE_KEYS as unknown as string[]);
  return Object.fromEntries((data ?? []).map((r: any) => [r.key, r.value]));
}

export async function getSmsConfig(): Promise<SmsConfig> {
  const env = process.env;
  if (env.YEMOT_API_KEY) {
    return {
      apiKey: env.YEMOT_API_KEY,
      systemNumber: env.YEMOT_SYSTEM_NUMBER || "",
      switchId: env.YEMOT_SWITCH_ID || "",
      phones: parsePhones(env.ADMIN_ALERT_PHONE || ""),
      source: "env"
    };
  }
  // 15 שניות: האתר רץ ב-3 מופעים, כך ששמירה מלוח המנהל נקלטת בכולם תוך רגע.
  const db = await memo(`private-sms-settings-${cfgCacheBust}`, 15_000, loadDbSettings).catch(() => ({} as Record<string, string>));
  return {
    apiKey: db.yemot_api_key || "",
    systemNumber: db.yemot_system_number || "",
    switchId: "",
    phones: parsePhones(db.admin_alert_phone || ""),
    source: db.yemot_api_key ? "db" : "none"
  };
}

export function isConfigured(c: SmsConfig): boolean {
  return !!c.apiKey && c.phones.length > 0 && !!(c.switchId || c.systemNumber);
}

const switchCache = new Map<string, string>();

async function resolveSwitch(c: SmsConfig): Promise<string> {
  if (c.switchId) return c.switchId;
  const cacheKey = c.apiKey.slice(-12) + ":" + c.systemNumber;
  const cached = switchCache.get(cacheKey);
  if (cached) return cached;
  const wanted = normalizeIsraeliPhone(c.systemNumber);
  let d: any = {};
  try {
    const r = await fetch(API + "/switches/search", { headers: { Authorization: "Bearer " + c.apiKey }, signal: AbortSignal.timeout(15_000), cache: "no-store" });
    d = await r.json().catch(() => ({}));
  } catch {
    throw new SmsError("אין חיבור לימות המשיח");
  }
  if (d?.success === false) throw new SmsError("מפתח ימות המשיח לא תקין");
  const hit = (d?.data?.items ?? []).find((i: any) => normalizeIsraeliPhone(String(i.number)) === wanted);
  if (!hit) throw new SmsError("מספר המערכת לא נמצא בחשבון ימות המשיח");
  switchCache.set(cacheKey, String(hit.id));
  return String(hit.id);
}

// מחזיר את מספר היחידות שחויבו. זורק SmsError עם הסבר בעברית כשנכשל.
export async function sendSms(c: SmsConfig, message: string, phones: string[] = c.phones): Promise<number> {
  if (!c.apiKey) throw new SmsError("לא הוגדר מפתח ימות המשיח");
  if (phones.length === 0) throw new SmsError("לא הוגדר טלפון למנהל");
  const headers = { Authorization: "Bearer " + c.apiKey, "switch-id": await resolveSwitch(c) };
  const body = new URLSearchParams({ phones: phones.join(":"), message, sendFlashMessage: "0" });
  let r: Response;
  try {
    r = await fetch(API + "/switch/SendSms", { method: "POST", headers, body, signal: AbortSignal.timeout(30_000), cache: "no-store" });
  } catch {
    throw new SmsUnknownError("אין חיבור לימות המשיח");
  }
  const d: any = await r.json().catch(() => ({}));
  if (r.status !== 200 || d?.responseStatus !== "OK") {
    const msg = String(d?.message || d?.error?.message || `HTTP ${r.status}`);
    throw new SmsError(/unit|יחיד|credit|balance/i.test(msg) ? "אין מספיק יחידות SMS בימות המשיח" : msg.slice(0, 200));
  }
  if (!d.sendCount) throw new SmsError("ימות המשיח לא שלחו (ייתכן שאין יחידות SMS)");
  return Number(d.Billing) || 0;
}

export async function smsBalance(c: SmsConfig): Promise<number | null> {
  try {
    const r = await fetch(API + "/switch/GetCustomerSmsTransactions", {
      headers: { Authorization: "Bearer " + c.apiKey, "switch-id": await resolveSwitch(c) },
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
