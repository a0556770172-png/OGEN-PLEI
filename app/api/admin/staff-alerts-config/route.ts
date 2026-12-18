import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { clearSmsConfigCache, getSmsConfig, isConfigured, normalizeIsraeliPhone, parsePhones, sendSms, smsBalance, SmsError, type SmsConfig } from "@/lib/yemotSms";

export const dynamic = "force-dynamic";

async function requireAdmin() {
  const result = await requireProfile();
  if ("error" in result) return { res: NextResponse.json({ error: result.error }, { status: result.status }) };
  if (result.profile.role !== "admin") return { res: NextResponse.json({ error: "רק המנהל" }, { status: 403 }) };
  return { profile: result.profile };
}

function view(c: SmsConfig) {
  return {
    source: c.source,
    configured: isConfigured(c),
    hasKey: !!c.apiKey,
    keyHint: c.apiKey ? "…" + c.apiKey.slice(-4) : null,
    systemNumber: c.systemNumber,
    phones: c.phones.join(", ")
  };
}

// הגדרות ה-SMS - המפתח עצמו לא חוזר לדפדפן, רק 4 התווים האחרונים שלו.
export async function GET() {
  const a = await requireAdmin();
  if ("res" in a) return a.res;
  return NextResponse.json(view(await getSmsConfig()));
}

// action: "save" (שמירה + בדיקה מול ימות המשיח) או "test" (שליחת SMS בדיקה).
export async function POST(req: Request) {
  const a = await requireAdmin();
  if ("res" in a) return a.res;
  const body = await req.json().catch(() => ({}));

  if (body?.action === "test") {
    const cfg = await getSmsConfig();
    if (!isConfigured(cfg)) return NextResponse.json({ error: "קודם צריך לשמור את ההגדרות" }, { status: 400 });
    try {
      const units = await sendSms(cfg, "בדיקה מעוגן פליי: התראות צוות הפיקוח מחוברות ועובדות.");
      return NextResponse.json({ ok: true, units, balance: await smsBalance(cfg) });
    } catch (e) {
      return NextResponse.json({ error: e instanceof SmsError ? e.message : "השליחה נכשלה" }, { status: 502 });
    }
  }

  const current = await getSmsConfig();
  if (current.source === "env") {
    return NextResponse.json({ error: "ההגדרות נקבעות כרגע בקובץ .env.local בשרת ולא מכאן" }, { status: 400 });
  }
  const apiKey = String(body?.apiKey ?? "").trim() || current.apiKey;
  const systemNumber = normalizeIsraeliPhone(String(body?.systemNumber ?? ""));
  const phones = parsePhones(String(body?.phones ?? ""));
  if (!/^yk_[A-Za-z0-9_\-]{20,}$/.test(apiKey)) return NextResponse.json({ error: "מפתח ימות המשיח לא תקין (מתחיל ב-yk_)" }, { status: 400 });
  if (!systemNumber) return NextResponse.json({ error: "מספר מערכת לא תקין" }, { status: 400 });
  if (phones.length === 0) return NextResponse.json({ error: "מספר טלפון לא תקין" }, { status: 400 });

  // בדיקה מול ימות המשיח לפני שמירה: המפתח עובד והמערכת שייכת לחשבון.
  const candidate: SmsConfig = { apiKey, systemNumber, switchId: "", phones, source: "db" };
  const balance = await smsBalance(candidate);
  if (balance === null) {
    return NextResponse.json({ error: "ימות המשיח לא אישרו את המפתח או את מספר המערכת" }, { status: 400 });
  }

  const admin = createAdminSupabase();
  const now = new Date().toISOString();
  const { error } = await admin.from("private_settings").upsert([
    { key: "yemot_api_key", value: apiKey, updated_at: now, updated_by: a.profile.id },
    { key: "yemot_system_number", value: systemNumber, updated_at: now, updated_by: a.profile.id },
    { key: "admin_alert_phone", value: phones.join(","), updated_at: now, updated_by: a.profile.id }
  ]);
  if (error) return NextResponse.json({ error: "השמירה נכשלה" }, { status: 500 });
  clearSmsConfigCache();
  return NextResponse.json({ ok: true, balance, ...view(candidate) });
}
