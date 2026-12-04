import { NextResponse } from "next/server";
import { getCachedUser } from "@/lib/auth-cache";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createDownloadUrl, BUCKETS } from "@/lib/r2";
import { isAppHolder } from "@/lib/partners";
import { isApk } from "@/lib/appKind";

// כתובת חתומה זמנית לקובץ ה-APK, לצורך "הפעלה בדפדפן" דרך apx (xnet2.co.il) - בלי להוריד
// את הקובץ בפועל למכשיר. בכוונה *לא* נוגע ב-downloads_count/download_events/נקודות: זו לא
// הורדה, רק טעינה זמנית בדפדפן של המבקר עצמו (ראו lib/r2.ts על ההפרדה בין הורדה לנגישות
// פומבית). תוקף ארוך יותר מהורדה רגילה (10 דקות במקום 5) כי אפליקציות גדולות לוקחות זמן
// להיטען ולהתפענח בצד הלקוח לפני שהבקשה בפועל יוצאת.
export async function POST(_request: Request, { params }: { params: { id: string } }) {
  const user = await getCachedUser();
  if (!user) return NextResponse.json({ error: "יש להתחבר כדי להפעיל אפליקציה" }, { status: 401 });

  const admin = createAdminSupabase();

  const { data: profile } = await admin.from("profiles").select("banned").eq("id", user.id).single();
  if (profile?.banned) return NextResponse.json({ error: "החשבון שלך חסום" }, { status: 403 });

  const { data: app, error: appErr } = await admin.from("apps").select("*").eq("id", params.id).single();
  if (appErr || !app) return NextResponse.json({ error: "האפליקציה לא נמצאה" }, { status: 404 });

  if (!isApk(app)) {
    return NextResponse.json({ error: "הפעלה בדפדפן זמינה רק לאפליקציות אנדרואיד (APK)" }, { status: 400 });
  }

  const isOwner = isAppHolder(app, user.id);
  let isStaffUser = false;
  if (!isOwner) {
    const { data: reqProfile } = await admin.from("profiles").select("role, is_moderator").eq("id", user.id).single();
    isStaffUser = !!reqProfile && (reqProfile.role === "admin" || !!reqProfile.is_moderator);
  }
  const isOwnerOrStaff = isOwner || isStaffUser;

  if (app.status !== "approved" && !isOwnerOrStaff) {
    return NextResponse.json({ error: "האפליקציה אינה זמינה כעת" }, { status: 403 });
  }

  if (!isOwnerOrStaff) {
    const pausedIndefinitely = app.download_paused;
    const pausedUntil = app.download_paused_until ? new Date(app.download_paused_until) : null;
    const pausedTemporarily = pausedUntil && pausedUntil.getTime() > Date.now();
    if (pausedIndefinitely || pausedTemporarily) {
      return NextResponse.json({ error: "המפתח השהה זמנית את הגישה לאפליקציה הזו. נסו שוב מאוחר יותר." }, { status: 403 });
    }
  }

  const url = await createDownloadUrl(BUCKETS.apps, app.file_key, app.file_name, 600);
  return NextResponse.json({ url });
}
