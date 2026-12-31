import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { isStaff } from "@/lib/auth-helpers";
import { requireUploader } from "@/lib/apiTokens";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { deleteObject, BUCKETS } from "@/lib/r2";
import { consumeOversizeGrant, quotaProfileFor, effectiveMaxUploadMb } from "@/lib/uploadQuota";
import { isAppHolder, holdersOf } from "@/lib/partners";
import { notifyUsers } from "@/lib/notifications";
import { notifyForApprovedApp } from "@/lib/notifications";
import { platformOverrideFor } from "@/lib/fileKind";
import { createVersionProposal } from "@/lib/versionProposals";
import { verifyUploadedFile } from "@/lib/uploadVerify";
import { iconForNewVersion } from "@/lib/extractIcon";

// שלב 2: אחרי שהקובץ החדש עלה ל-R2 בהצלחה. כל גרסה חדשה (בדיוק כמו אפליקציה חדשה) עוברת
// בדיקה ידנית לפני שהיא מתפרסמת:
//   * אפליקציה שכבר מפורסמת - הגרסה נשמרת כהצעה ממתינה (app_version_proposals). האפליקציה
//     ממשיכה להופיע בחנות עם הגרסה הקודמת, והקובץ הישן נמחק רק אחרי שהצוות מאשר.
//   * אפליקציה שעוד לא פורסמה (ממתינה/נדחתה) - מעדכנים אותה ישירות, כמו קודם.
//   * מנהל בפועל - מתפרסם מיד.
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
  if (!isOwner && !staff) {
    return NextResponse.json({ error: "אין הרשאה לאפליקציה זו" }, { status: 403 });
  }
  // אפליקציה שמקורה בהצעה ציבורית: מי שהציע אותה לא יכול לעדכן גרסה, אבל צוות כן.
  if (app.source === "public_suggestion" && !staff) {
    return NextResponse.json({ error: "אפליקציה שפורסמה מהצעה ציבורית אינה ניתנת לעריכה/עדכון גרסה." }, { status: 403 });
  }

  const { fileKey, fileName, version, zipTarget } = await request.json().catch(() => ({}));
  if (!fileKey || !fileName) {
    return NextResponse.json({ error: "חסרים פרטי קובץ" }, { status: 400 });
  }
  const previousFileKey = app.file_key as string;

  // אפליקציה שיתופית: כל שותף יכול להעלות גרסה בלי אישור של השני. הגרסה נרשמת על השותפות של
  // שניהם, והשותף השני מקבל התראה (לידיעה בלבד) על מה שהועלה בשם השותפות.
  const informOtherPartner = () => {
    if (!app.partner_id || !isOwner) return;
    const others = holdersOf(app).filter((id) => id !== user.id);
    notifyUsers(others, {
      kind: "app_partner",
      title: `${profile.username} העלה גרסה חדשה של "${app.name}" בשם השותפות שלכם`,
      body: `גרסה ${version?.trim() || app.version} נשלחה לבדיקת הצוות. אין צורך באישור שלך.`,
      url: `/apps/${app.id}`
    }).catch(() => {});
  };

  // מנהל בפועל שמעדכן גרסה לא צריך שהאפליקציה תחזור לתור בדיקה - כמו בהעלאה ראשונית.
  // כל שאר המקרים (מפתח רגיל, וגם צוות פיקוח שאינו מנהל) - חוזרים לתור בדיקה כרגיל.
  const isAdminUpload = profile.role === "admin";
  const platformOverride = platformOverrideFor(String(fileName), zipTarget);

  // מכסת הגודל וההרשאות: של מי שמעלה אם הוא הבעלים/השותף, אחרת של בעל האפליקציה (או של הצוות
  // עצמו אם התקרה שלו גבוהה יותר) - אותה בחירה בדיוק כמו ב-version-upload-init.
  const { profile: quotaProfile, baseMaxMb, privateUpload } = await quotaProfileFor(app, profile);
  // הקובץ חייב להיות כזה שנוצר ב-version-upload-init לאפליקציה הזו (בתיקיית הבעלים), והגודל
  // נלקח ממה שנשמר בפועל באחסון.
  const uploaded = await verifyUploadedFile({
    key: fileKey,
    prefix: `apps/${app.developer_id}/`,
    maxMb: effectiveMaxUploadMb(quotaProfile, baseMaxMb, { privateUpload })
  });
  if ("error" in uploaded) return NextResponse.json({ error: uploaded.error }, { status: uploaded.status });
  const fileSize = uploaded.size;

  const newIconKey = app.icon_key ? null : await iconForNewVersion(uploaded.key, app.developer_id);

  if (app.status === "approved" && !isAdminUpload) {
    try {
      await createVersionProposal({
        app_id: app.id,
        uploader_id: user.id,
        kind: "owner",
        version: version?.trim() || app.version,
        file_key: uploaded.key,
        file_name: String(fileName),
        file_size_bytes: fileSize,
        icon_key: newIconKey,
        name: null,
        short_description: null,
        description_html: null,
        category: null,
        min_android_version: null,
        offline_support: null,
        platform_override: platformOverride
      });
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || "שגיאה בשמירת הגרסה החדשה" }, { status: 500 });
    }
    await consumeOversizeGrant(quotaProfile, fileSize, baseMaxMb, { privateUpload });
    informOtherPartner();
    return NextResponse.json({ ok: true, pendingProposal: true });
  }

  const { error } = await admin
    .from("apps")
    .update({
      file_key: fileKey,
      file_name: fileName,
      file_size_bytes: fileSize,
      version: version?.trim() || app.version,
      platform_override: platformOverride,
      ...(newIconKey ? { icon_key: newIconKey } : {}),
      status: isAdminUpload ? "approved" : "pending",
      review_note: null,
      reviewed_by: isAdminUpload ? user.id : null,
      reviewed_at: isAdminUpload ? new Date().toISOString() : null,
      // נשלחה שוב לבדיקה - השעה עד לבדיקת ה-AI (אפליקציות בתשלום) נספרת מעכשיו
      submitted_at: new Date().toISOString(),
      ai_attempts: 0,
      updated_at: new Date().toISOString(),
      ...(isAdminUpload && app.status === "approved" ? { last_updated_at: new Date().toISOString() } : {})
    })
    .eq("id", app.id);

  if (error) {
    return NextResponse.json({ error: `שגיאה בשמירת הגרסה החדשה: ${error.message}` }, { status: 500 });
  }

  // אם הקובץ החדש חרג מהמכסה הרגילה - "שורפים" הרשאה אחת (קודם קרדיט הפניה, ואז הרשאת אדמין).
  await consumeOversizeGrant(quotaProfile, fileSize, baseMaxMb, { privateUpload });

  informOtherPartner();

  // מנקים את קובץ הגרסה הקודמת מהאחסון כדי לא לצבור קבצים מיותרים (לא קריטי אם נכשל)
  if (previousFileKey && previousFileKey !== fileKey) {
    await deleteObject(BUCKETS.apps, previousFileKey).catch(() => {});
  }

  // מנהל בפועל שמעדכן גרסה - האפליקציה אושרה מיד, אז שולחים התראות למנויים כבר עכשיו.
  // (גרסה של מפתח רגיל חוזרת לתור בדיקה ותשלח התראות באישור הצוות, ב-app/api/admin/review.)
  if (isAdminUpload) {
    try {
      await notifyForApprovedApp(app.id);
    } catch {
      // ignore
    }
  }

  revalidatePath("/");
  revalidatePath(`/apps/${app.id}`);
  revalidatePath("/users");
  revalidatePath(`/users/${app.developer_id}`);
  if (app.partner_id) revalidatePath(`/users/${app.partner_id}`);

  return NextResponse.json({ ok: true });
}
