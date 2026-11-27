import { createAdminSupabase } from "./supabase/admin";
import { PRO_MAX } from "./constants";
import { holdersOf, type AppHolders } from "./partners";
import { notifyUsers } from "./notifications";

// מסלול PRO MAX - ניתן אוטומטית למי שהאפליקציות הפרטיות שלו הגיעו ל-PRO_MAX.downloads הורדות
// "מזכות". הספירה עצמה נעשית במסד (private_qualified_downloads, מיגרציה 0085):
//   * רק אפליקציות פרטיות (לא כאלה שנוצרו מהצעה ציבורית).
//   * הורדות של משתמשים אחרים בלבד - לא של הבעלים/השותף, ולא של חשבונות חסומים.
//   * כל משתמש נספר עד PRO_MAX.perUserCap הורדות לכל אפליקציה.
//   * באפליקציה שיתופית ההורדות מתחלקות שווה בשווה, כמו המוניטין.

// כמה הורדות מזכות יש למשתמש. null = לא הצלחנו לחשב.
export async function getQualifiedDownloads(profileId: string): Promise<number | null> {
  const admin = createAdminSupabase();
  const { data, error } = await admin.rpc("private_qualified_downloads", { p_user: profileId, p_cap: PRO_MAX.perUserCap });
  return !error && typeof data === "number" ? data : null;
}

// מה שמתעדכן בפרופיל במתן המסלול. PRO MAX כולל תמיד גם PRO.
export function proMaxPatch(status: "earned" | "granted") {
  return { is_pro_max: true, pro_max_status: status, is_pro: true, pro_status: "approved" as const };
}

export async function notifyProMaxGranted(profileId: string) {
  await notifyUsers([profileId], {
    kind: "pro_max",
    title: "ברכות! קיבלת את מסלול PRO MAX",
    body: "יותר מקום, קדימות בבדיקה, העלאה חודשית של עד 1GB ועוד. לחצו לפרטים.",
    url: "/whats-new"
  });
}

// מעניק את המסלול אם המשתמש עומד בסף. מי שמנהל הסיר ממנו את המסלול לא מקבל אותו שוב אוטומטית.
// מחזיר true רק אם המסלול ניתן עכשיו.
export async function grantProMaxIfEarned(profileId: string, knownDownloads?: number | null): Promise<boolean> {
  const downloads = knownDownloads ?? (await getQualifiedDownloads(profileId));
  if (downloads === null || downloads < PRO_MAX.downloads) return false;
  const admin = createAdminSupabase();
  // התנאים בתוך העדכון עצמו - שתי הורדות במקביל לא יעניקו (ויתריעו) פעמיים
  const { data } = await admin
    .from("profiles")
    .update(proMaxPatch("earned"))
    .eq("id", profileId)
    .eq("is_pro_max", false)
    .neq("pro_max_status", "revoked")
    .select("id");
  if (!data?.length) return false;
  await notifyProMaxGranted(profileId).catch(() => {});
  return true;
}

// נקרא אחרי הורדה של משתמש אחר. בדיקה זולה קודם (מונה ההורדות), והספירה המלאה רק למי שקרוב.
export async function maybeGrantProMaxForApp(app: AppHolders) {
  const admin = createAdminSupabase();
  for (const holderId of holdersOf(app)) {
    const { data: p } = await admin.from("profiles").select("is_pro_max, pro_max_status").eq("id", holderId).single();
    if (!p || p.is_pro_max || p.pro_max_status === "revoked") continue;
    const { data: apps } = await admin
      .from("apps")
      .select("downloads_count")
      .eq("source", "developer_upload")
      .or(`developer_id.eq.${holderId},partner_id.eq.${holderId}`);
    // מונה ההורדות תמיד גדול או שווה לספירה המזכה, ולכן אם הוא מתחת לסף אין מה לבדוק
    const raw = (apps ?? []).reduce((sum, a) => sum + (a.downloads_count ?? 0), 0);
    if (raw < PRO_MAX.downloads) continue;
    await grantProMaxIfEarned(holderId);
  }
}
