import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireUploader } from "@/lib/apiTokens";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { awardUploadPointsOnce } from "@/lib/points";
import { planFor, PAYMENTS } from "@/lib/constants";
import { effectiveMaxUploadMb, consumeOversizeGrant } from "@/lib/uploadQuota";
import { notifyForApprovedApp } from "@/lib/notifications";
import { sanitizeUserHtml } from "@/lib/sanitizeHtml";
import { platformOverrideFor } from "@/lib/fileKind";
import { assignSlug } from "@/lib/appSlug";
import { isImagesBanned, IMAGES_BANNED_MESSAGE } from "@/lib/imageBan";
import { cleanPackageName } from "@/lib/appPath";
import { validateVideoRequest, isValidVideoKey } from "@/lib/media";
import { resolvePartner } from "@/lib/partners";
import { notifyUsers } from "@/lib/notifications";
import { verifyUploadedFile } from "@/lib/uploadVerify";
import { businessTrackReleased, isBusinessTrackVisible } from "@/lib/businessTrack";

export async function POST(request: Request) {
  const result = await requireUploader(request);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user, profile } = result;

  // מנהל יכול גם הוא להעלות אפליקציות בעצמו, בדיוק כמו מפתח רגיל
  if (profile.role !== "developer" && profile.role !== "admin") {
    return NextResponse.json({ error: "רק חשבון מפתח יכול להעלות אפליקציות" }, { status: 403 });
  }

  const body = await request.json();
  const { name, shortDescription, descriptionHtml, version, category, fileKey, fileName, iconKey, minAndroidVersion, offlineSupport, zipTarget, packageName, screenshotKeys, videoKey, partnerUsername, priceAgorot: rawPriceAgorot } = body;

  // מחיר (באגורות) - רק בחשבון עסקי (PRO MAX). בלי מחיר = אפליקציה חינמית כמו עד היום.
  let priceAgorot: number | null = null;
  if (rawPriceAgorot !== undefined && rawPriceAgorot !== null && rawPriceAgorot !== "") {
    if (!isBusinessTrackVisible(profile, await businessTrackReleased())) {
      return NextResponse.json({ error: "מחיר לאפליקציה אינו זמין כרגע" }, { status: 403 });
    }
    if (!profile.is_business || !profile.is_pro_max) {
      return NextResponse.json({ error: "מחיר לאפליקציה זמין רק בחשבון עסקי (PRO MAX)" }, { status: 403 });
    }
    const n = Number(rawPriceAgorot);
    if (!Number.isInteger(n) || n < PAYMENTS.minPriceAgorot || n > PAYMENTS.maxPriceAgorot) {
      return NextResponse.json({ error: "המחיר חייב להיות בין 1 ל-1,000 ₪" }, { status: 400 });
    }
    priceAgorot = n;
  }
  // "אופליין / אונליין / לא ידוע" - נשאל תמיד באותה חלונית אישור כמו שאלת הנטפרי; אם משום
  // מה לא הגיע ערך תקין (למשל מטופס ישן שעוד לא עודכן), נופלים חזרה ל"לא ידוע" בלי להכשיל
  // את ההעלאה כולה בגלל זה.
  const validOfflineSupport = ["offline", "online", "unknown"].includes(offlineSupport) ? offlineSupport : "unknown";

  if (!name || !fileKey || !fileName) {
    return NextResponse.json({ error: "חסרים שדות חובה" }, { status: 400 });
  }
  if (!version || !String(version).trim()) {
    return NextResponse.json({ error: "חובה למלא את מספר הגרסה" }, { status: 400 });
  }
  // חובה לציין גרסת אנדרואיד מינימלית נדרשת בכל העלאה - כדי שמשתמשים ידעו מראש אם
  // המכשיר שלהם תואם, לפני שהם מורידים.
  if (!minAndroidVersion || !String(minAndroidVersion).trim()) {
    return NextResponse.json({ error: "חובה לציין גרסת אנדרואיד מינימלית נדרשת" }, { status: 400 });
  }

  // העלאה שיתופית: שני שותפים שווים - המוניטין מתחלק ביניהם, ושניהם יכולים לערוך ולעדכן גרסאות.
  let partner: { id: string; username: string } | null = null;
  if (typeof partnerUsername === "string" && partnerUsername.trim()) {
    const resolved = await resolvePartner(partnerUsername, user.id);
    if ("error" in resolved) return NextResponse.json({ error: resolved.error }, { status: 400 });
    partner = resolved;
  }

  const plan = planFor(profile);
  // תקרת הגודל האפקטיבית - כוללת הרשאת גודל חד-פעמית שאדמין נתן (size_override_mb) וגם
  // קרדיט חריגת 150MB שנצבר מהפניות (ראו lib/uploadQuota.ts).
  const effectiveMaxMb = effectiveMaxUploadMb(profile, plan.maxFileMb, { privateUpload: true });
  if (iconKey && (typeof iconKey !== "string" || !iconKey.startsWith(`icons/${user.id}/`) || iconKey.includes(".."))) {
    return NextResponse.json({ error: "אין הרשאה לאייקון הזה" }, { status: 403 });
  }

  const admin = createAdminSupabase();
  const { count } = await admin
    .from("apps")
    .select("id", { count: "exact", head: true })
    .eq("developer_id", user.id)
    .neq("status", "archived");

  if ((count ?? 0) >= plan.maxApps) {
    return NextResponse.json({ error: `הגעת למכסת האפליקציות המקסימלית (${plan.maxApps})` }, { status: 400 });
  }

  // מנהל בפועל שמעלה אפליקציה/תוכנה בעצמו לא צריך לעבור תור בדיקה נפרד - הוא כבר הסמכות
  // העליונה באתר, ואין טעם שיאשר לעצמו את מה שהוא כבר בדק לפני ההעלאה. מפתחים רגילים
  // (וגם צוות פיקוח שהוא לא מנהל בפועל) עדיין עוברים את תור הבדיקה הרגיל כרגיל.
  const initialStatus = profile.role === "admin" ? "approved" : "pending";

  // צילומי מסך: רק מפתחות שייכים למעלה עצמו (screenshots/<userId>/...), לפי מכסת המסלול.
  const validScreenshotKeys: string[] = Array.isArray(screenshotKeys)
    ? screenshotKeys
        .filter((k: unknown) => typeof k === "string" && k.startsWith(`screenshots/${user.id}/`) && !k.includes(".."))
        .slice(0, plan.maxScreenshots)
    : [];

  // משתמש חסום מהעלאת תמונות: לא צילומי מסך ולא אייקון ידני (אייקון שחולץ אוטומטית מה-APK מותר)
  const validVideoKey = isValidVideoKey(videoKey, user.id) ? videoKey : null;
  if (isImagesBanned(profile) && (validScreenshotKeys.length > 0 || validVideoKey || (iconKey && !String(iconKey).includes("-auto-extracted.")))) {
    return NextResponse.json({ error: IMAGES_BANNED_MESSAGE }, { status: 403 });
  }

  // הגודל נלקח מהקובץ שנשמר בפועל באחסון, לא ממה שהדפדפן שלח
  const uploaded = await verifyUploadedFile({ key: fileKey, prefix: `apps/${user.id}/`, maxMb: effectiveMaxMb });
  if ("error" in uploaded) return NextResponse.json({ error: uploaded.error }, { status: uploaded.status });
  const fileSize = uploaded.size;

  const { data: app, error } = await admin
    .from("apps")
    .insert({
      developer_id: user.id,
      ...(partner ? { partner_id: partner.id } : {}),
      name,
      short_description: shortDescription ?? "",
      description_html: sanitizeUserHtml(descriptionHtml ?? ""),
      version: version || "1.0.0",
      category: category || "general",
      icon_key: iconKey ?? null,
      file_key: fileKey,
      file_name: fileName,
      file_size_bytes: fileSize,
      min_android_version: String(minAndroidVersion).trim(),
      offline_support: validOfflineSupport,
      package_name: cleanPackageName(packageName),
      screenshot_keys: validScreenshotKeys,
      video_key: validVideoKey,
      // סידור אוטומטי: APK -> אפליקציות, תוכנה -> תוכנות, ZIP -> לפי בחירת המשתמש (lib/fileKind.ts)
      platform_override: platformOverrideFor(String(fileName), zipTarget),
      status: initialStatus,
      ...(priceAgorot != null ? { price_agorot: priceAgorot } : {}),
      ...(initialStatus === "approved" ? { reviewed_by: user.id, reviewed_at: new Date().toISOString() } : {})
    })
    .select()
    .single();

  if (error || !app) {
    // חושפים את השגיאה האמיתית מ-Supabase (כמו שעשינו בהרשמה) כדי לאבחן תקלות סכימה/מסד-נתונים
    // ישירות מהמסך, בלי צורך לחפור שוב בלוגים בכל פעם שמשהו נכשל.
    return NextResponse.json(
      { error: error?.message ? `שגיאה בשמירת האפליקציה: ${error.message}` : "שגיאה בשמירת האפליקציה", code: (error as any)?.code },
      { status: 500 }
    );
  }

  // כתובת קריאה לעמוד האפליקציה (שם חבילה, או שם-מעלה/שם-אפליקציה) - ראו lib/appSlug.ts
  const slug = await assignSlug(app.id);
  if (slug) app.slug = slug;

  // מוניטין על ההעלאה ניתן רק באישור הצוות (app/api/admin/review) - לא כאן. מנהל שמעלה
  // מאושר מיד, ולכן מקבל אותו כבר עכשיו.
  if (initialStatus === "approved") await awardUploadPointsOnce(app.id, user.id, partner?.id);

  // השותף מקבל התראה שצורף כשותף לאפליקציה.
  if (partner) {
    notifyUsers([partner.id], {
      kind: "app_partner",
      title: `${profile.username} צירף אותך כשותף באפליקציה "${name}"`,
      body: "המוניטין של האפליקציה מתחלק ביניכם שווה בשווה, ושניכם יכולים לערוך אותה ולהעלות גרסאות מהפרופיל (אזור מפתח).",
      url: `/apps/${app.id}`
    }).catch(() => {});
  }

  // אם הקובץ חרג מהמכסה הרגילה - "שורפים" הרשאה אחת (קודם קרדיט הפניה, ואז הרשאת אדמין).
  await consumeOversizeGrant(profile, fileSize, plan.maxFileMb, { privateUpload: true });

  // חשוב במיוחד כשמנהל מעלה ומאושר מיידית: בלי זה, הפרופיל הציבורי שלו (/users/[id]) יכול
  // להציג עותק ישן מה-Router Cache של Next.js ולא להראות את מה שהוא בדיוק העלה.
  if (initialStatus === "approved") {
    revalidatePath("/");
    revalidatePath(`/apps/${app.id}`);
    revalidatePath("/users");
    revalidatePath(`/users/${user.id}`);
    if (partner) revalidatePath(`/users/${partner.id}`);
    try {
      await notifyForApprovedApp(app.id);
    } catch {
      // ignore
    }
  }

  return NextResponse.json({ app });
}
