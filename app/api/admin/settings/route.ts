import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { publishWaitingPaidApps } from "@/lib/notifications";

// עדכון הגדרות האתר הגלובליות - מנהל בלבד
export async function PATCH(request: Request) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { profile } = result;

  if (profile.role !== "admin") {
    return NextResponse.json({ error: "רק מנהל יכול לשנות הגדרות אתר" }, { status: 403 });
  }

  const { requireEmailVerification, forumButtonVisible, businessTrackReleased } = await request.json().catch(() => ({}));
  const patch: Record<string, any> = { updated_at: new Date().toISOString() };
  if (typeof requireEmailVerification === "boolean") patch.require_email_verification = requireEmailVerification;
  if (typeof forumButtonVisible === "boolean") patch.forum_button_visible = forumButtonVisible;
  if (typeof businessTrackReleased === "boolean") patch.business_track_released = businessTrackReleased;
  if (!("require_email_verification" in patch) && !("forum_button_visible" in patch) && !("business_track_released" in patch)) {
    return NextResponse.json({ error: "ערך לא תקין" }, { status: 400 });
  }

  const admin = createAdminSupabase();
  // החודש שבו אפליקציה צריכה להימכר נספר רק מהרגע שהקונים רואים אותה.
  if (patch.business_track_released === true) {
    const { error: clockError } = await admin.from("apps").update({ sales_clock_at: patch.updated_at, sales_alerted_at: null, sales_alert_sms_at: null }).not("price_cents", "is", null);
    if (clockError) return NextResponse.json({ error: "שגיאה בעדכון ההגדרות" }, { status: 500 });
  }
  const { error } = await admin
    .from("site_settings")
    .update(patch)
    .eq("id", true);

  if (error) return NextResponse.json({ error: "שגיאה בעדכון ההגדרות" }, { status: 500 });
  if (patch.business_track_released !== true) return NextResponse.json({ ok: true });

  publishWaitingPaidApps().catch(() => {});
  // התראה בפעמון לכל המשתמשים, פעם אחת בלבד (מיגרציה 0097).
  const { data: notified, error: announceError } = await admin.rpc("announce_business_track");
  if (announceError) console.error("business announcement failed:", announceError.message);
  return NextResponse.json({ ok: true, notified: announceError ? null : notified });
}
