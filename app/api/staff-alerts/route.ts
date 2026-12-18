import { NextResponse } from "next/server";
import { requireProfile, isStaff } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { getSmsConfig, isConfigured, sendSms, smsBalance, SmsError } from "@/lib/yemotSms";
import { notifyAdminsInApp } from "@/lib/notifications";
import {
  STAFF_ALERT_CATEGORIES, STAFF_ALERT_URGENCY, STAFF_ALERT_MAX_CHARS, buildAlertSms,
  type StaffAlertCategory, type StaffAlertUrgency
} from "@/lib/staffAlerts";

export const dynamic = "force-dynamic";

// הגבלה נגד הצפה (וחיוב יחידות SMS): עד 5 התראות ל-10 דקות לכל חבר צוות.
const WINDOW_MIN = 10;
const MAX_PER_WINDOW = 5;

// מנהל רואה את כל ההתראות; פיקוח רואה רק את מה שהוא עצמו שלח.
export async function GET(req: Request) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { profile } = result;
  if (!isStaff(profile)) return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });

  // ?mine=1 - חלון השליחה מציג רק את ההתראות של השולח עצמו, גם כשהוא המנהל.
  const isAdmin = profile.role === "admin" && new URL(req.url).searchParams.get("mine") !== "1";
  const admin = createAdminSupabase();
  let q = admin
    .from("staff_alerts")
    .select("id, sender_id, category, urgency, message, sms_status, sms_error, sms_units, handled_at, admin_note, created_at, sender:profiles!staff_alerts_sender_id_fkey(id, username, role, is_moderator)")
    .order("created_at", { ascending: false })
    .limit(isAdmin ? 200 : 20);
  if (!isAdmin) q = q.eq("sender_id", profile.id);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: "שגיאה בטעינה" }, { status: 500 });

  const cfg = await getSmsConfig();
  const ready = isConfigured(cfg);
  return NextResponse.json({
    alerts: data ?? [],
    smsReady: ready,
    ...(isAdmin ? { balance: ready ? await smsBalance(cfg) : null } : {})
  });
}

export async function POST(req: Request) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { profile } = result;
  if (!isStaff(profile)) return NextResponse.json({ error: "רק צוות הפיקוח יכול לשלוח התראה" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const message = String(body?.message ?? "").replace(/\r/g, "").trim();
  const category = (String(body?.category ?? "other") in STAFF_ALERT_CATEGORIES ? body.category : "other") as StaffAlertCategory;
  const urgency = (String(body?.urgency ?? "normal") in STAFF_ALERT_URGENCY ? body.urgency : "normal") as StaffAlertUrgency;

  if ([...message].length < 3) return NextResponse.json({ error: "כתוב בכמה מילים מה הבעיה" }, { status: 400 });
  if ([...message].length > STAFF_ALERT_MAX_CHARS) {
    return NextResponse.json({ error: `ההודעה ארוכה מדי (עד ${STAFF_ALERT_MAX_CHARS} תווים)` }, { status: 400 });
  }

  const admin = createAdminSupabase();
  const since = new Date(Date.now() - WINDOW_MIN * 60_000).toISOString();
  const { count } = await admin
    .from("staff_alerts")
    .select("id", { count: "exact", head: true })
    .eq("sender_id", profile.id)
    .gte("created_at", since);
  if ((count ?? 0) >= MAX_PER_WINDOW) {
    return NextResponse.json({ error: `שלחת כבר ${MAX_PER_WINDOW} התראות ב-${WINDOW_MIN} הדקות האחרונות. נסה שוב בעוד כמה דקות.` }, { status: 429 });
  }

  const smsText = buildAlertSms({ senderName: profile.username, category, urgency, message });
  const { data: row, error } = await admin
    .from("staff_alerts")
    .insert({ sender_id: profile.id, category, urgency, message, sms_text: smsText })
    .select("id")
    .single();
  if (error || !row) return NextResponse.json({ error: "שמירת ההתראה נכשלה" }, { status: 500 });

  // SMS מיידי למנהל. כשל כאן לא מבטל את ההתראה - היא כבר שמורה ותופיע בלוח המנהל.
  let smsStatus: "sent" | "failed" | "skipped" = "skipped";
  let smsError: string | null = null;
  let units: number | null = null;
  const cfg = await getSmsConfig();
  if (isConfigured(cfg)) {
    try {
      units = await sendSms(cfg, smsText);
      smsStatus = "sent";
    } catch (e) {
      smsStatus = "failed";
      smsError = e instanceof SmsError ? e.message : "שגיאה לא צפויה בשליחה";
    }
  } else {
    smsError = "שליחת SMS עוד לא הוגדרה (לוח המנהל > התראות מהצוות > הגדרות)";
  }
  await admin.from("staff_alerts").update({ sms_status: smsStatus, sms_error: smsError, sms_units: units }).eq("id", row.id);

  // גם התראה באתר + Web Push למנהל - גיבוי כשה-SMS לא יצא.
  await notifyAdminsInApp({
    kind: "staff_alert",
    title: `התראת צוות${urgency === "normal" ? "" : ` (${STAFF_ALERT_URGENCY[urgency]})`}: ${STAFF_ALERT_CATEGORIES[category]}`,
    body: `${profile.username}: ${message.slice(0, 140)}`,
    url: "/dashboard/admin?tab=staffAlerts"
  }).catch(() => {});

  return NextResponse.json({ ok: true, id: row.id, smsStatus, smsError });
}
