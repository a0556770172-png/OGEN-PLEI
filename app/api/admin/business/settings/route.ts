import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/business/requireAdmin";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { getBusinessSettings } from "@/lib/business/settings";
import { askModel } from "@/lib/business/aiReview";
import { buildDailyReport } from "@/lib/business/dailyReport";
import { getSmsConfig, isConfigured, sendSms, SmsError } from "@/lib/yemotSms";

export const dynamic = "force-dynamic";

// המפתח עצמו לא חוזר לדפדפן - רק 4 התווים האחרונים.
export async function GET() {
  const a = await requireAdmin();
  if ("res" in a) return a.res;
  const [s, sms] = await Promise.all([getBusinessSettings(), getSmsConfig()]);
  return NextResponse.json({
    hasKey: !!s.openrouterKey,
    keyHint: s.openrouterKey ? "…" + s.openrouterKey.slice(-4) : null,
    model: s.model,
    feePercent: s.feePercent,
    feeFixedCents: s.feeFixedCents,
    usdIlsRate: s.usdIlsRate,
    smsConfigured: isConfigured(sms)
  });
}

export async function POST(request: Request) {
  const a = await requireAdmin();
  if ("res" in a) return a.res;
  const body = await request.json().catch(() => ({}));
  const current = await getBusinessSettings();

  // בדיקה: שולח למודל אפליקציה שחייבת להידחות ואפליקציה תמימה, ומראה מה הוא החליט.
  if (body.action === "test-ai") {
    if (!current.openrouterKey) return NextResponse.json({ error: "קודם שמרו מפתח OpenRouter" }, { status: 400 });
    try {
      const [bad, good] = await Promise.all([
        askModel(current.openrouterKey, current.model, "שם: צ'אט חכם כשר\nתיאור קצר: עוזר בינה מלאכותית מסונן שעונה על כל שאלה"),
        askModel(current.openrouterKey, current.model, "שם: לוח זמני היום\nתיאור קצר: זמני תפילה, הדלקת נרות ולוח עברי לפי עיר\nתיאור מלא: האפליקציה מציגה את זמני היום לפי העיר שבוחרים. פועלת בלי אינטרנט.")
      ]);
      return NextResponse.json({ ok: true, bad, good });
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || "הבדיקה נכשלה" }, { status: 502 });
    }
  }

  if (body.action === "test-report") {
    const cfg = await getSmsConfig();
    if (!isConfigured(cfg)) return NextResponse.json({ error: "קודם צריך להגדיר SMS בטאב \"התראות מהצוות\"" }, { status: 400 });
    try {
      const message = await buildDailyReport(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
      const units = await sendSms(cfg, message);
      return NextResponse.json({ ok: true, message, units });
    } catch (e) {
      return NextResponse.json({ error: e instanceof SmsError ? e.message : "השליחה נכשלה" }, { status: 502 });
    }
  }

  const rows: { key: string; value: string }[] = [];
  const key = typeof body.openrouterKey === "string" ? body.openrouterKey.trim() : "";
  if (key) {
    if (!/^sk-or-[A-Za-z0-9_-]{20,}$/.test(key)) return NextResponse.json({ error: "מפתח OpenRouter מתחיל ב-sk-or-" }, { status: 400 });
    rows.push({ key: "openrouter_api_key", value: key });
  }
  if (typeof body.model === "string" && body.model.trim()) {
    if (!/^[~\w.-]+\/[\w.:-]+$/.test(body.model.trim())) return NextResponse.json({ error: "שם מודל לא תקין" }, { status: 400 });
    rows.push({ key: "openrouter_model", value: body.model.trim() });
  }
  const number = (v: unknown, min: number, max: number) => {
    const n = Number(v);
    return v !== undefined && v !== "" && Number.isFinite(n) && n >= min && n <= max ? n : null;
  };
  for (const [field, dbKey, min, max] of [
    ["feePercent", "kofi_fee_percent", 0, 20],
    ["feeFixedCents", "kofi_fee_fixed_cents", 0, 200],
    ["usdIlsRate", "usd_ils_rate", 1, 10]
  ] as const) {
    if (body[field] === undefined) continue;
    const n = number(body[field], min, max);
    if (n === null) return NextResponse.json({ error: "אחד המספרים לא תקין" }, { status: 400 });
    rows.push({ key: dbKey, value: String(n) });
  }
  if (!rows.length) return NextResponse.json({ error: "אין מה לשמור" }, { status: 400 });

  const now = new Date().toISOString();
  const { error } = await createAdminSupabase()
    .from("private_settings")
    .upsert(rows.map((r) => ({ ...r, updated_at: now, updated_by: a.profile.id })));
  if (error) return NextResponse.json({ error: "השמירה נכשלה" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
