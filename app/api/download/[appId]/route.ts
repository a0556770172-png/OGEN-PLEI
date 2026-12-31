import { NextResponse } from "next/server";
import { getCachedUser } from "@/lib/auth-cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createDownloadUrl, BUCKETS } from "@/lib/r2";
import { awardAppPoints } from "@/lib/points";
import { maybeGrantProMaxForApp } from "@/lib/proMax";
import { isAppHolder } from "@/lib/partners";
import { notifyQualityThresholds } from "@/lib/qualityAlerts";
import { hasBought } from "@/lib/payments/orders";
import { businessTrackReleased } from "@/lib/businessTrack";

export async function POST(request: Request, { params }: { params: { appId: string } }) {
  const supabase = createServerSupabase();
  const user = await getCachedUser();
  if (!user) return NextResponse.json({ error: "יש להתחבר כדי להוריד" }, { status: 401 });

  const admin = createAdminSupabase();

  const { data: profile } = await admin.from("profiles").select("banned").eq("id", user.id).single();
  if (profile?.banned) return NextResponse.json({ error: "החשבון שלך חסום" }, { status: 403 });

  const { data: app, error: appErr } = await admin.from("apps").select("*").eq("id", params.appId).single();
  if (appErr || !app) return NextResponse.json({ error: "האפליקציה לא נמצאה" }, { status: 404 });

  const isOwner = isAppHolder(app, user.id);
  let isStaffUser = false;
  let isAdminUser = false;
  if (!isOwner) {
    const { data: reqProfile } = await admin.from("profiles").select("role, is_moderator").eq("id", user.id).single();
    isStaffUser = !!reqProfile && (reqProfile.role === "admin" || !!reqProfile.is_moderator);
    isAdminUser = reqProfile?.role === "admin";
  }
  const isOwnerOrStaff = isOwner || isStaffUser;

  // מי שקנה מוריד תמיד: גם אם האפליקציה הוסרה, הושהתה או חזרה לבדיקה אחרי הקנייה.
  const bought = app.price_cents != null && !isOwner && (await hasBought(app.id, user.id));
  if (app.price_cents != null && !isOwner && !isAdminUser && !bought && !(await businessTrackReleased())) {
    return NextResponse.json({ error: "האפליקציה לא נמצאה" }, { status: 404 });
  }

  if (app.status !== "approved" && !isOwnerOrStaff && !bought) {
    return NextResponse.json({ error: "האפליקציה אינה זמינה להורדה" }, { status: 403 });
  }

  if (app.sales_frozen_at && !isOwnerOrStaff && !bought) {
    return NextResponse.json({ error: "המכירה של האפליקציה מוקפאת כרגע" }, { status: 403 });
  }

  // המפתח (או צוות) יכולים להוריד גם כשההורדה מושהית, כדי לבדוק את הקובץ - זה חוסם רק הורדות של אחרים
  if (!isOwnerOrStaff && !bought) {
    const pausedIndefinitely = app.download_paused;
    const pausedUntil = app.download_paused_until ? new Date(app.download_paused_until) : null;
    const pausedTemporarily = pausedUntil && pausedUntil.getTime() > Date.now();
    if (pausedIndefinitely || pausedTemporarily) {
      return NextResponse.json({ error: "המפתח השהה זמנית את ההורדה של האפליקציה הזו. נסו שוב מאוחר יותר." }, { status: 403 });
    }
  }

  // אפליקציה שהקובץ שלה נעול: רק בעלים/צוות או מי שרכש אותה יכולים להוריד. באפליקציה עם מפתח
  // הפעלה או יצירת קשר הקובץ פתוח להורדה, והתשלום הוא על ההפעלה.
  const isLockedFile = app.price_cents != null && app.delivery_type === "file";
  if (isLockedFile && !isOwnerOrStaff && !bought) {
    return NextResponse.json({ error: "זו אפליקציה בתשלום - יש לרכוש אותה לפני ההורדה" }, { status: 402 });
  }

  // ההורדה עצמה אינה מוגבלת יותר - כל משתמש יכול להוריד כמה שהוא רוצה. ההגבלה היחידה
  // היא על מתן הנקודות: רק 10 ההורדות הראשונות של המשתמש בכל 24 שעות מזכות בנקודות
  // (למפתח, ובעתיד גם למוריד אם יתווסף) - כדי למנוע זיוף נקודות ע"י הורדות חוזרות
  // ונשנות, בלי לחסום את היכולת להמשיך ולהוריד אפליקציות מעבר לזה.
  // הורדה של אפליקציה בתשלום נספרת כמו כל הורדה (נקודות ו-PRO MAX).
  const DAILY_POINTS_DOWNLOAD_LIMIT = 10;
  let pointsEligible = isOwnerOrStaff ? false : true;
  if (pointsEligible) {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count: recentDownloads } = await admin
      .from("download_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("created_at", since);
    pointsEligible = (recentDownloads ?? 0) < DAILY_POINTS_DOWNLOAD_LIMIT;
  }

  const url = await createDownloadUrl(BUCKETS.apps, app.file_key, app.file_name);

  // המפתח שמוריד את האפליקציה/תוכנה *שלו* יכול להוריד כמה פעמים שהוא רוצה (למשל לבדיקה) -
  // אבל זה נרשם כ"הורדה" (גם במונה downloads_count וגם ב-download_events, שמשמש גם לספירת
  // משתמשים ייחודיים) רק פעם אחת אי-פעם, כדי שהורדות בדיקה חוזרות של המפתח עצמו לא ינפחו
  // את הנתונים. לא נוגע במשתמשים/צוות רגילים שמורידים - שם כל הורדה נרשמת כרגיל.
  let shouldRecord = true;
  if (isOwner) {
    const { count: ownerPriorDownloads } = await admin
      .from("download_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("app_id", app.id);
    shouldRecord = (ownerPriorDownloads ?? 0) === 0;
  }

  if (shouldRecord) {
    const { error: incError } = await admin.rpc("increment_app_downloads", { p_id: app.id });
    if (incError) await admin.from("apps").update({ downloads_count: app.downloads_count + 1 }).eq("id", app.id);
    // שומרים גם את הגרסה שהורדה - לזיהוי עתידי של עדכון זמין (פיצ'ר 5, ראו lib/updates.ts).
    await admin.from("download_events").insert({ user_id: user.id, app_id: app.id, downloaded_version: app.version });
  }

  if (app.status === "approved" && !isOwnerOrStaff && pointsEligible) {
    const POINTS_PER_DOWNLOAD = 2;
    // באפליקציה שיתופית המוניטין מתחלק שווה בשווה בין השותפים (נקודה לכל אחד).
    await awardAppPoints(app, POINTS_PER_DOWNLOAD, "download");
  }

  // הורדה של משתמש אחר לאפליקציה פרטית - ייתכן שהמפתח (או השותף) הגיע עכשיו ל-PRO MAX.
  // רץ ברקע: ההורדה לא מחכה לבדיקה.
  if (app.status === "approved" && !isOwner && app.source !== "public_suggestion") {
    maybeGrantProMaxForApp(app).catch(() => {});
  }

  // אפליקציה חדשה שעברה עכשיו את סף ההורדות של עוקבים - גם זה ברקע.
  if (app.status === "approved" && shouldRecord) {
    notifyQualityThresholds(app.id).catch(() => {});
  }

  return NextResponse.json({ url });
}
