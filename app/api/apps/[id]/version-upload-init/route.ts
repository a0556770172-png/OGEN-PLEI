import { NextResponse } from "next/server";
import { isStaff } from "@/lib/auth-helpers";
import { requireUploader } from "@/lib/apiTokens";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createUploadUrl, BUCKETS } from "@/lib/r2";
import { effectiveMaxUploadMb, quotaProfileFor } from "@/lib/uploadQuota";
import { isAppHolder } from "@/lib/partners";
import { isDeclaredSize } from "@/lib/uploadVerify";

function sanitize(name: string) {
  return name.replace(/[^a-zA-Z0-9.\-_]/g, "_").slice(-80);
}

// שלב 1 בהעלאת גרסה חדשה לאפליקציה קיימת: מייצר קישור חתום להעלאת קובץ ה-APK החדש.
// בניגוד ל-upload-init הרגיל, כאן לא בודקים מכסת מספר אפליקציות (זו לא אפליקציה נוספת, רק גרסה חדשה לאותה אחת).
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const result = await requireUploader(request);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user, profile, viaToken } = result;

  const admin = createAdminSupabase();
  const { data: app } = await admin.from("apps").select("*").eq("id", params.id).single();
  if (!app) return NextResponse.json({ error: "האפליקציה לא נמצאה" }, { status: 404 });

  // דרך כלי ההעלאה מעדכנים רק אפליקציות של בעל החשבון - בלי הרשאות צוות על של אחרים.
  const staff = !viaToken && isStaff(profile);
  const isOwner = isAppHolder(app, user.id);
  // מפתח מעדכן גרסה לאפליקציה שלו, או צוות (מנהל/פיקוח) מעדכן של כל אחד.
  if (!isOwner && !staff) {
    return NextResponse.json({ error: "אין הרשאה לאפליקציה זו" }, { status: 403 });
  }
  // אפליקציה שמקורה בהצעה ציבורית: מי שהציע אותה לא יכול לעדכן גרסה, אבל צוות כן.
  if (app.source === "public_suggestion" && !staff) {
    return NextResponse.json({ error: "אפליקציה שפורסמה מהצעה ציבורית אינה ניתנת לעריכה/עדכון גרסה." }, { status: 403 });
  }

  const { fileName, fileSize, contentType } = await request.json().catch(() => ({}));
  if (!fileName || !isDeclaredSize(fileSize) || !contentType) {
    return NextResponse.json({ error: "חסרים פרטי קובץ" }, { status: 400 });
  }

  // מכסת הגודל: של מי שמעלה אם הוא הבעלים/השותף, ואם צוות עורך של מישהו אחר - של בעל האפליקציה
  // (או של הצוות עצמו, אם התקרה שלו גבוהה יותר - למשל הרשאת חריגה של עד 1GB שנתן לעצמו).
  const { profile: quotaProfile, baseMaxMb, privateUpload } = await quotaProfileFor(app, profile);
  // תקרה אפקטיבית - כוללת הרשאת גודל חד-פעמית שאדמין נתן וקרדיט חריגת 150MB מהפניות.
  const effectiveMaxMb = effectiveMaxUploadMb(quotaProfile, baseMaxMb, { privateUpload });
  const maxBytes = effectiveMaxMb * 1024 * 1024;
  if (fileSize > maxBytes) {
    return NextResponse.json({ error: `גודל הקובץ חורג מהמותר (מקסימום ${effectiveMaxMb}MB)` }, { status: 400 });
  }

  const fileKey = `apps/${app.developer_id}/${crypto.randomUUID()}-${sanitize(fileName)}`;
  const uploadUrl = await createUploadUrl(BUCKETS.apps, fileKey, contentType, fileSize);

  return NextResponse.json({ uploadUrl, fileKey });
}
