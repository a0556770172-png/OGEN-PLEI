import { createAdminSupabase } from "./supabase/admin";
import { holdersOf, splitEqually, type AppHolders } from "./partners";

// סף נקודות למתן PRO אוטומטי - כל מי שמגיע לסף הזה (מכל מקור נקודות: העלאות, הורדות,
// הצעות אפליקציות שאושרו וכו') מקבל אוטומטית שדרוג ל-PRO, גם אם אינו מפתח עדיין
// (במקרה כזה הוא פשוט "ייהנה" מהמכסה המוגברת ברגע שיהפוך למפתח).
const PRO_POINTS_THRESHOLD = 300;

export async function addPoints(profileId: string, delta: number) {
  const admin = createAdminSupabase();

  // עדכון אטומי במסד (מיגרציה 0073) - בלי אובדן עדכונים כשכמה הורדות/לייקים מגיעים יחד
  const { data: updatedPoints, error: rpcError } = await admin.rpc("add_points", { p_id: profileId, p_delta: delta });
  if (!rpcError) {
    if (typeof updatedPoints !== "number") return; // הפרופיל לא קיים
    if (updatedPoints >= PRO_POINTS_THRESHOLD) {
      await admin.from("profiles").update({ is_pro: true, pro_status: "approved" }).eq("id", profileId).eq("is_pro", false);
    }
    return;
  }

  // גיבוי (לפני המיגרציה): קריאה-חישוב-כתיבה כמו קודם
  const { data: profile } = await admin.from("profiles").select("points, is_pro").eq("id", profileId).single();
  if (!profile) return;

  // greatest(0, ...) - מוניטין לא אמור לרדת מתחת לאפס (ראו גם תיקון מקביל ב-add_points ב-DB,
  // migration 0081; הנתיב הזה הוא רק גיבוי למקרה שה-RPC עצמו לא קיים).
  const newPoints = Math.max(0, (profile.points ?? 0) + delta);
  const patch: Record<string, any> = { points: newPoints };
  if (!profile.is_pro && newPoints >= PRO_POINTS_THRESHOLD) {
    patch.is_pro = true;
    patch.pro_status = "approved";
  }

  await admin.from("profiles").update(patch).eq("id", profileId);
}

// מעניק מוניטין על אפליקציה. אם היא שיתופית (apps.partner_id) - הסכום מתחלק שווה בשווה בין
// השותפים, ולכל אחד נרשמת שורה ביומן (points_log) כדי שהחישוב בהעברות בעלות יישאר מדויק.
// reasonForPartner מאפשר סיבה שונה לשותף (למשל "upload_partner") - בגלל האינדקס הייחודי על
// reason='upload' שמאפשר שורת העלאה אחת בלבד לכל אפליקציה.
export async function awardAppPoints(app: AppHolders & { id: string }, total: number, reason: string, reasonForPartner = reason) {
  const admin = createAdminSupabase();
  const shares = splitEqually(total, holdersOf(app)).filter((s) => s.amount !== 0);
  for (const s of shares) {
    const isPartner = !!app.partner_id && s.profileId === app.partner_id;
    await admin.from("points_log").insert({ profile_id: s.profileId, delta: s.amount, reason: isPartner ? reasonForPartner : reason, app_id: app.id });
    await addPoints(s.profileId, s.amount);
  }
}

// מוניטין על העלאה פרטית (10 - כפול מהצעה ציבורית, שמזכה ב-5) - ניתן רק כשהאפליקציה מאושרת
// (לא בזמן ההעלאה), ופעם אחת לכל
// אפליקציה: נבדק לפי שורת "upload" קיימת ב-points_log, כך שאישור חוזר (למשל אחרי ארכיון)
// או אפליקציה ישנה שכבר קיבלה מוניטין בהעלאה (לפני השינוי) לא מקבלים שוב.
export const UPLOAD_POINTS = 10;

export async function awardUploadPointsOnce(appId: string, developerId: string, partnerId?: string | null): Promise<boolean> {
  const admin = createAdminSupabase();
  // בשיתופית מוניטין ההעלאה מתחלק שווה בשווה (5 לכל שותף). חלק הבעלים נרשם בסיבה "upload" -
  // והאינדקס הייחודי עליה הוא ההגנה מפני מתן כפול; חלק השותף נרשם רק אם חלק הבעלים נרשם.
  const [owner, partner] = splitEqually(UPLOAD_POINTS, partnerId ? [developerId, partnerId] : [developerId]);
  // תוקן: בדיקת COUNT לפני ה-INSERT היתה check-then-act לא אטומי - שני אישורים כמעט-בו-זמניים
  // (לחיצה כפולה בטעות) יכלו שניהם לראות count=0 ושניהם להכניס שורה, כלומר 20 נקודות
  // במקום 10 להעלאה אחת. עכשיו ההגנה האמיתית היא אינדקס ייחודי חלקי ב-DB
  // (points_log_upload_once_idx, migration 0081) - ה-INSERT השני מתנגש ונכשל, לא רק נבדק.
  const { error } = await admin
    .from("points_log")
    .insert({ profile_id: developerId, delta: owner.amount, reason: "upload", app_id: appId });
  if (error) {
    if (error.code === "23505") return false; // כבר ניתן - "הפסדנו" במירוץ, לא שגיאה אמיתית
    throw new Error(`שגיאה ברישום מוניטין העלאה: ${error.message}`);
  }
  await addPoints(developerId, owner.amount);
  if (partner && partner.amount) {
    await admin.from("points_log").insert({ profile_id: partner.profileId, delta: partner.amount, reason: "upload_partner", app_id: appId });
    await addPoints(partner.profileId, partner.amount);
  }
  return true;
}
