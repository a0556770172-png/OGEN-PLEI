import { NextResponse } from "next/server";
import { requireProfile, isStaff } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";
import { afterApproval, revalidateApp } from "@/lib/appReview";

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user, profile } = result;

  if (!isStaff(profile)) {
    return NextResponse.json({ error: "רק צוות ניהול/פיקוח יכול לבצע פעולה זו" }, { status: 403 });
  }

  const { action, note } = await request.json();
  const admin = createAdminSupabase();

  const validActions: Record<string, string> = {
    approve: "approved",
    reject: "rejected",
    archive: "archived",
    restore: "pending"
  };
  const newStatus = validActions[action];
  if (!newStatus) return NextResponse.json({ error: "פעולה לא חוקית" }, { status: 400 });

  const { data: app } = await admin.from("apps").select("*").eq("id", params.id).single();
  if (!app) return NextResponse.json({ error: "האפליקציה לא נמצאה" }, { status: 404 });

  await admin
    .from("apps")
    .update({
      status: newStatus,
      review_note: note ?? null,
      reviewed_by: user.id,
      reviewed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      // אפליקציה שנדחתה לא תאושר יותר אוטומטית ע"י ה-AI (lib/business/aiReview.ts)
      ...(action === "reject" || action === "archive" ? { was_rejected: true } : action === "approve" ? { was_rejected: false } : {}),
      // הוחזרה לתור ע"י הצוות - אדם מחליט, לא ה-AI
      ...(action === "restore" ? { ai_attempts: 3 } : {})
    })
    .eq("id", params.id);

  if (action === "approve") await afterApproval(app);

  if (action === "approve" || action === "reject") {
    await logAudit({
      actorId: user.id,
      action: action === "approve" ? "approve_app" : "reject_app",
      targetType: "app",
      targetId: params.id,
      targetLabel: app.name,
      meta: { previousStatus: app.status, note: note ?? null },
      undoable: true
    });
  }

  // חשוב: דף הבית (וכל דף שמציג את רשימת האפליקציות/פרטי האפליקציה) הוא force-dynamic,
  // כלומר תמיד שולף נתונים טריים בבקשה חדשה מהשרת - אבל דפדפן שמנווט אליו בניווט צד-לקוח
  // (קליק על לינק בתוך האתר, לא רענון מלא) עלול לקבל עותק שמור מה-Router Cache הפנימי של
  // Next.js למשך עד כ-30 שניות. זה בדיוק הגורם לבאג שדווח: "אישרתי והאפליקציה לא מופיעה
  // בחנות/בפרופיל הציבורי" - היא בעצם כן אושרה, רק שהדף שהוצג היה גרסה ישנה שנשמרה מקומית.
  // revalidatePath מנקה את זה באופן יזום ברגע האישור. באג ספציפי שתוקן כאן: הפרופיל הציבורי
  // (/users/[id]) לא היה ברשימת הנתיבים שמתנקים - רק "/users" (רשימת המשתמשים הכללית).
  revalidateApp(app);

  return NextResponse.json({ ok: true });
}
