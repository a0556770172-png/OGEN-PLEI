import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireProfile, isStaff } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { addPoints } from "@/lib/points";
import { extractIconFromUpload } from "@/lib/extractIcon";
import { logAudit } from "@/lib/audit";
import { notifyForApprovedApp } from "@/lib/notifications";
import { sanitizeUserHtml } from "@/lib/sanitizeHtml";
import { assignSlug } from "@/lib/appSlug";
import { cleanPackageName } from "@/lib/appPath";

export const maxDuration = 60;
export const runtime = "nodejs";

const SUGGESTION_POINTS = 5;

// אישור/דחייה של הצעת אפליקציה - צוות (מנהל/פיקוח) בלבד.
// אישור מזכה את המציע ב-5 נק' (פעם אחת בלבד, גם אם מישהו ילחץ פעמיים בטעות),
// ואם הצבירה הכוללת שלו מגיעה ל-300, הוא משודרג אוטומטית ל-PRO (ראו lib/points.ts).
//
// חשוב: בעבר "אישור" כאן רק סימן את ההצעה כמאושרת והעניק נקודות - הוא לא פרסם
// שום דבר בפועל בחנות! זה בדיוק מה שגרם לבאג "אישרתי וזה לא עובר לחנות" - אישור
// הצעה מעולם לא היה אמור לפרסם את זה, זו הייתה רק "הצעה שכדאי להוסיף", לא בדיקת
// אפליקציה אמיתית. עכשיו, אם להצעה יש קובץ מצורף, אישור שלה יוצר בפועל רשומת
// אפליקציה מאושרת ומפרסמת אותה מיד בחנות - כי אישור ע"י צוות הוא כבר הבדיקה עצמה.
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user, profile } = result;

  if (!isStaff(profile)) {
    return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });
  }

  const { status } = await request.json().catch(() => ({}));
  if (status !== "approved" && status !== "rejected") {
    return NextResponse.json({ error: "סטטוס לא חוקי" }, { status: 400 });
  }

  const admin = createAdminSupabase();
  const { data: suggestion } = await admin.from("app_suggestions").select("*").eq("id", params.id).single();
  if (!suggestion) return NextResponse.json({ error: "ההצעה לא נמצאה" }, { status: 404 });

  await admin
    .from("app_suggestions")
    .update({ status, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
    .eq("id", suggestion.id);

  let createdAppId: string | null = suggestion.created_app_id ?? null;

  // תוקן: "!suggestion.points_awarded" היה check-then-act לא אטומי על ערך שנקרא בתחילת
  // הפונקציה - אישור כפול (לחיצה כפולה) יכול היה לשלם 10 נקודות במקום 5. ה-UPDATE המותנה
  // (.eq על points_awarded=false) הוא ההגנה האמיתית: רק מי שבאמת קיבל שורה בחזרה משלם.
  if (status === "approved") {
    const { data: claimedPoints } = await admin
      .from("app_suggestions")
      .update({ points_awarded: true })
      .eq("id", suggestion.id)
      .eq("points_awarded", false)
      .select("id");
    if (claimedPoints && claimedPoints.length > 0) {
      await admin.from("points_log").insert({
        profile_id: suggestion.suggested_by,
        delta: SUGGESTION_POINTS,
        reason: "app_suggestion_approved"
      });
      await addPoints(suggestion.suggested_by, SUGGESTION_POINTS);
    }
  }

  // יצירת האפליקציה בפועל בחנות - רק אם יש קובץ מצורף (הצעות ישנות בלי קובץ לא ניתנות
  // לפרסום אוטומטי) ורק אם עדיין לא נוצרה אפליקציה מההצעה הזו בעבר.
  // תוקן: הבדיקה "!createdAppId" (ערך שנקרא בתחילת הפונקציה) היתה check-then-act לא אטומי -
  // אישור כפול (לחיצה כפולה) יכול היה ליצור שתי רשומות apps נפרדות מאותה הצעה, כלומר
  // האפליקציה מתפרסמת פעמיים בחנות. created_app_id עצמו נודע רק *אחרי* היצירה ולכן לא יכול
  // לשמש כנעילה - משתמשים ב-app_creation_claimed (migration 0081) כנעילה אטומית לפני היצירה:
  // רק מי שבאמת "השתלט" (קיבל שורה בחזרה מה-UPDATE המותנה) ממשיך ליצור את האפליקציה.
  let wonCreationClaim = false;
  if (status === "approved" && suggestion.file_key && suggestion.file_name && suggestion.file_size_bytes && !createdAppId) {
    const { data: claimedCreation } = await admin
      .from("app_suggestions")
      .update({ app_creation_claimed: true })
      .eq("id", suggestion.id)
      .eq("app_creation_claimed", false)
      .is("created_app_id", null)
      .select("id");
    wonCreationClaim = !!(claimedCreation && claimedCreation.length > 0);
  }
  if (wonCreationClaim) {
    // מנסים לחלץ אייקון מתוך קובץ ההתקנה לפני יצירת הרשומה, כדי שהאפליקציה
    // תתפרסם מיד עם אייקון ולא תצטרך תיקון ידני מאוחר יותר - רק אם המציע לא כבר העלה
    // אייקון ידנית בטופס עצמו (suggestion.icon_key), כדי לא לבזבז ניסיון חילוץ מיותר.
    let iconKey: string | null = null;
    let packageName: string | null = null;
    try {
      // גם כשהמציע העלה אייקון בעצמו קוראים את שם החבילה (לכתובת /apps/com.myapp), בלי לחלץ אייקון
      const iconResult = await extractIconFromUpload(suggestion.file_key, suggestion.suggested_by, !!suggestion.icon_key);
      if (!suggestion.icon_key && iconResult.iconKey !== null) iconKey = iconResult.iconKey;
      packageName = iconResult.packageName ?? null;
    } catch {
      // חילוץ אייקון הוא נוחות בלבד - לא מכשילים את פרסום האפליקציה בגללו
    }

    // מעדיפים את השדות המלאים שהמציע מילא בטופס (תיאור קצר/מלא, קטגוריה, אייקון) אם קיימים -
    // הצעות ישנות שהוגשו לפני שהטופס הושלם עדיין נופלות חזרה ל"note" הישן כברירת מחדל.
    const { data: newApp, error: createError } = await admin
      .from("apps")
      .insert({
        developer_id: suggestion.suggested_by,
        name: suggestion.app_name,
        short_description: (suggestion.short_description?.trim() || suggestion.note?.trim() || suggestion.app_name).slice(0, 140),
        description_html: suggestion.description_html
          ? sanitizeUserHtml(suggestion.description_html)
          : suggestion.note
          ? sanitizeUserHtml(`<p>${suggestion.note}</p>`)
          : "",
        version: suggestion.version?.trim() || "1.0.0",
        category: suggestion.category?.trim() || "general",
        icon_key: suggestion.icon_key ?? iconKey,
        file_key: suggestion.file_key,
        file_name: suggestion.file_name,
        file_size_bytes: suggestion.file_size_bytes,
        min_android_version: suggestion.min_android_version ?? null,
        offline_support: suggestion.offline_support ?? "unknown",
        package_name: cleanPackageName(packageName),
        screenshot_keys: Array.isArray(suggestion.screenshot_keys) ? suggestion.screenshot_keys : [],
        video_key: suggestion.video_key ?? null,
        // מקור: הצעה ציבורית - לא ניתנת לעריכה ע"י המציע (ראו app/api/apps/[id]/route.ts).
        source: "public_suggestion",
        developer_name: suggestion.developer_name?.trim() || null,
        status: "approved",
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString()
      })
      .select("id")
      .single();

    if (!createError && newApp) {
      createdAppId = newApp.id;
      await assignSlug(newApp.id);
      await admin.from("app_suggestions").update({ created_app_id: newApp.id }).eq("id", suggestion.id);
      revalidatePath("/");
      revalidatePath(`/apps/${newApp.id}`);
      try {
        await notifyForApprovedApp(newApp.id);
      } catch {
        // התראות לא מכשילות את הפרסום
      }
    } else {
      // ה-INSERT עצמו נכשל אחרי שכבר "ניצחנו" את הנעילה - משחררים אותה כדי שניסיון
      // אישור חוזר (למשל אחרי שהבעיה שגרמה לכשל תוקנה) לא יישאר נעול לנצח בלי אפליקציה.
      await admin.from("app_suggestions").update({ app_creation_claimed: false }).eq("id", suggestion.id);
    }
  }

  await logAudit({
    actorId: user.id,
    action: status === "approved" ? "approve_suggestion" : "reject_suggestion",
    targetType: "suggestion",
    targetId: suggestion.id,
    targetLabel: suggestion.app_name,
    meta: { createdAppId },
    undoable: false
  });

  return NextResponse.json({ ok: true, createdAppId });
}
