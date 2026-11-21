import { createAdminSupabase } from "./supabase/admin";
import { REFERRAL, LIMITS } from "./constants";
import { isAppHolder, type AppHolders } from "./partners";
import type { Profile } from "@/types/database";

type QuotaProfile = Pick<Profile, "id" | "size_override_mb" | "referral_size_override_credits">;

// תקרת הגודל האפקטיבית (MB) להעלאה של משתמש נתון מול מכסת הבסיס שלו, בהתחשב ב:
//   1. הרשאת גודל חד-פעמית שאדמין נתן ידנית (size_override_mb)
//   2. קרדיט חריגת 150MB שנצבר מהפניות (referral_size_override_credits)
export function effectiveMaxUploadMb(profile: QuotaProfile, baseMaxMb: number): number {
  const adminOverride =
    profile.size_override_mb && profile.size_override_mb > baseMaxMb ? profile.size_override_mb : 0;
  const referralOverride =
    (profile.referral_size_override_credits ?? 0) > 0 && REFERRAL.sizeOverrideMb > baseMaxMb
      ? REFERRAL.sizeOverrideMb
      : 0;
  return Math.max(baseMaxMb, adminOverride, referralOverride);
}

// על פרופיל של מי נגזרת מכסת הגודל בהעלאת גרסה חדשה לאפליקציה קיימת:
//   * הבעלים או השותף של האפליקציה - על הפרופיל של מי שמעלה (כמו בהעלאה רגילה).
//   * צוות שעורך אפליקציה של מישהו אחר - על הפרופיל של בעל האפליקציה, אלא אם לצוות עצמו
//     יש תקרה גבוהה יותר (למשל הרשאת חריגה של עד 1GB שנתן לעצמו) - אז משתמשים בה.
export async function quotaProfileFor<T extends QuotaProfile & { is_pro: boolean }>(app: AppHolders, actor: T): Promise<{ profile: T; baseMaxMb: number }> {
  const baseFor = (p: { is_pro: boolean }) => (p.is_pro ? LIMITS.pro : LIMITS.free).maxFileMb;
  if (isAppHolder(app, actor.id)) return { profile: actor, baseMaxMb: baseFor(actor) };
  const admin = createAdminSupabase();
  const { data: owner } = await admin.from("profiles").select("*").eq("id", app.developer_id).single();
  if (!owner) return { profile: actor, baseMaxMb: baseFor(actor) };
  const ownerMax = effectiveMaxUploadMb(owner as any, baseFor(owner as any));
  const actorMax = effectiveMaxUploadMb(actor, baseFor(actor));
  return actorMax > ownerMax
    ? { profile: actor, baseMaxMb: baseFor(actor) }
    : { profile: owner as unknown as T, baseMaxMb: baseFor(owner as any) };
}

// נקרא אחרי העלאה מוצלחת. אם הקובץ חרג מהמכסה הרגילה - "שורף" הרשאה אחת:
// קודם קרדיט הפניה (המשתמש הרוויח אותו בעצמו, וייתכן שיש כמה), ורק אם הוא לא
// מספיק לכסות את הקובץ - את הרשאת האדמין החד-פעמית.
export async function consumeOversizeGrant(
  profile: QuotaProfile,
  fileSizeBytes: number,
  baseMaxMb: number
): Promise<void> {
  if (fileSizeBytes <= baseMaxMb * 1024 * 1024) return; // נשאר בתוך המכסה הרגילה - לא נצרך כלום

  const admin = createAdminSupabase();
  const credits = profile.referral_size_override_credits ?? 0;

  if (credits > 0 && fileSizeBytes <= REFERRAL.sizeOverrideMb * 1024 * 1024) {
    await admin.from("profiles").update({ referral_size_override_credits: credits - 1 }).eq("id", profile.id);
    return;
  }

  if (profile.size_override_mb && profile.size_override_mb > baseMaxMb) {
    await admin.from("profiles").update({ size_override_mb: null }).eq("id", profile.id);
  }
}
