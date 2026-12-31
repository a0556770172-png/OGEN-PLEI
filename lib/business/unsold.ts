import { createAdminSupabase } from "@/lib/supabase/admin";
import { notifyAdminsInApp } from "@/lib/notifications";
import { getSmsConfig, isConfigured, sendSms, SmsUnknownError } from "@/lib/yemotSms";
import { PAYMENTS } from "@/lib/constants";
import { israelNow } from "./schedule";

const DAYS = PAYMENTS.unsoldAlertDays;

// אפליקציה בתשלום שלא נקנתה חודש: התראה למנהל באתר וב-SMS. ההקפאה עצמה רק בהחלטת המנהל.
export async function alertUnsoldApps(): Promise<number> {
  const admin = createAdminSupabase();
  const { data, error } = await admin.rpc("flag_unsold_apps", { p_days: DAYS });
  if (error) throw new Error(error.message);
  const flagged = (data ?? []) as { app_id: string; app_name: string }[];
  if (flagged.length) {
    await notifyAdminsInApp({
      kind: "app_unsold",
      title: flagged.length === 1 ? `"${flagged[0].app_name}" לא נקנתה ${DAYS} יום` : `${flagged.length} אפליקציות לא נקנו ${DAYS} יום`,
      body: "לחצו כדי להחליט: להקפיא, או לתת עוד חודש.",
      url: "/dashboard/admin?tab=business"
    }).catch((e) => console.error("unsold notification:", e?.message));
  }
  await sendUnsoldSms();
  return flagged.length;
}

// ה-SMS נפרד מההתראה באתר: אם השליחה נכשלה (למשל מפתח לא תקין) מנסים שוב בסיבוב הבא.
async function sendUnsoldSms(): Promise<void> {
  const { hour } = israelNow();
  if (hour < 9 || hour >= 22) return;
  const cfg = await getSmsConfig();
  if (!isConfigured(cfg)) return;

  const admin = createAdminSupabase();
  const claimedAt = new Date().toISOString();
  // תפיסה לפני השליחה, כדי ששני מופעים של האתר לא ישלחו את אותה הודעה.
  const { data: apps, error } = await admin
    .from("apps")
    .update({ sales_alert_sms_at: claimedAt })
    .not("sales_alerted_at", "is", null)
    .is("sales_alert_sms_at", null)
    .is("sales_frozen_at", null)
    .eq("status", "approved")
    .select("id, name");
  if (error) throw new Error(error.message);
  if (!apps?.length) return;

  const names = apps.slice(0, 3).map((a) => a.name.slice(0, 30)).join(", ");
  const more = apps.length > 3 ? ` ועוד ${apps.length - 3}` : "";
  try {
    await sendSms(cfg, `עוגן פליי: לא נקנו ${DAYS} יום: ${names}${more}. להחלטה: לוח המנהל, מסלול עסקי`);
  } catch (e: any) {
    console.error("unsold sms failed:", e?.message);
    // משחררים לניסיון נוסף רק אם בטוח שלא נשלח כלום.
    if (!(e instanceof SmsUnknownError)) await admin.from("apps").update({ sales_alert_sms_at: null }).in("id", apps.map((a) => a.id));
  }
}
