import { createAdminSupabase } from "./supabase/admin";
import { REFERRAL, PRO_MAX, PAYMENTS, MAX_SUGGESTION_MB, planFor, bigUploadAvailable } from "./constants";
import { isAppHolder, type AppHolders } from "./partners";
import type { Profile } from "@/types/database";

type QuotaProfile = Pick<
  Profile,
  "id" | "size_override_mb" | "referral_size_override_credits" | "is_pro" | "is_pro_max" | "pro_max_big_upload_used_at"
>;

// תקרת הגודל האפקטיבית (MB) להעלאה של משתמש נתון מול מכסת הבסיס שלו, בהתחשב ב:
//   1. הרשאת גודל חד-פעמית שאדמין נתן ידנית (size_override_mb)
//   2. קרדיט חריגת 150MB שנצבר מהפניות (referral_size_override_credits)
//   3. בהעלאה פרטית בלבד (privateUpload) - ההעלאה החודשית הגדולה של PRO MAX (עד 1GB)
export function effectiveMaxUploadMb(profile: QuotaProfile, baseMaxMb: number, opts: { privateUpload?: boolean } = {}): number {
  const adminOverride =
    profile.size_override_mb && profile.size_override_mb > baseMaxMb ? profile.size_override_mb : 0;
  const referralOverride =
    (profile.referral_size_override_credits ?? 0) > 0 && REFERRAL.sizeOverrideMb > baseMaxMb
      ? REFERRAL.sizeOverrideMb
      : 0;
  const monthlyBig = opts.privateUpload && bigUploadAvailable(profile) ? PRO_MAX.bigUploadMb : 0;
  return Math.max(baseMaxMb, adminOverride, referralOverride, monthlyBig);
}

// תקרת הגודל בשלב ה-finalize של העלאה ציבורית (הצעה / עדכון ציבורי). null = בלי הגבלה.
// לחלון "ללא הגבלה" יש חסד של שעה, כדי שהעלאה שהתחילה בתוכו ונמשכה אחרי שפג לא תידחה.
export function publicUploadMaxMb(profile: QuotaProfile & { unlimited_public_upload_until?: string | null }): number | null {
  const until = profile.unlimited_public_upload_until ? new Date(profile.unlimited_public_upload_until).getTime() : 0;
  if (until > Date.now() - 60 * 60 * 1000) return null;
  return effectiveMaxUploadMb(profile, MAX_SUGGESTION_MB);
}

// על פרופיל של מי נגזרת מכסת הגודל בהעלאת גרסה חדשה לאפליקציה קיימת:
//   * הבעלים או השותף של האפליקציה - על הפרופיל של מי שמעלה (כמו בהעלאה רגילה).
//   * צוות שעורך אפליקציה של מישהו אחר - על הפרופיל של בעל האפליקציה, אלא אם לצוות עצמו
//     יש תקרה גבוהה יותר (למשל הרשאת חריגה של עד 1GB שנתן לעצמו) - אז משתמשים בה.
// privateUpload = false לאפליקציה שמקורה בהצעה ציבורית (ההטבה החודשית של PRO MAX לא חלה עליה).
export async function quotaProfileFor<T extends QuotaProfile>(
  app: AppHolders & { source?: string | null; price_cents?: number | null },
  actor: T
): Promise<{ profile: T; baseMaxMb: number; privateUpload: boolean }> {
  // אפליקציה בתשלום: עד 2GB לכל גרסה, בלי לצרוך הרשאות חריגה.
  if (app.price_cents != null) return { profile: actor, baseMaxMb: PAYMENTS.maxFileMb, privateUpload: true };
  const privateUpload = app.source !== "public_suggestion";
  const pick = (p: T) => ({ profile: p, baseMaxMb: planFor(p).maxFileMb, privateUpload });
  if (isAppHolder(app, actor.id)) return pick(actor);
  const admin = createAdminSupabase();
  const { data: owner } = await admin.from("profiles").select("*").eq("id", app.developer_id).single();
  if (!owner) return pick(actor);
  const ownerMax = effectiveMaxUploadMb(owner as unknown as T, planFor(owner as any).maxFileMb, { privateUpload });
  const actorMax = effectiveMaxUploadMb(actor, planFor(actor).maxFileMb, { privateUpload });
  return actorMax > ownerMax ? pick(actor) : pick(owner as unknown as T);
}

// כמה צילומי מסך מותרים לאפליקציה קיימת: לפי המסלול של בעל האפליקציה, או של מי שעורך אם הוא
// שותף עם מסלול גבוה יותר. אפליקציה שמקורה בהצעה ציבורית - המכסה הרגילה.
export async function screenshotLimitFor(app: AppHolders & { source?: string | null }, actor: QuotaProfile): Promise<number> {
  if (app.source === "public_suggestion") return planFor(null).maxScreenshots;
  if (actor.id === app.developer_id) return planFor(actor).maxScreenshots;
  const actorLimit = isAppHolder(app, actor.id) ? planFor(actor).maxScreenshots : 0;
  const admin = createAdminSupabase();
  const { data: owner } = await admin.from("profiles").select("is_pro, is_pro_max").eq("id", app.developer_id).single();
  return Math.max(actorLimit, planFor(owner).maxScreenshots);
}

// נקרא אחרי העלאה מוצלחת. אם הקובץ חרג מהמכסה הרגילה - "שורף" הרשאה אחת:
// קודם קרדיט הפניה (המשתמש הרוויח אותו בעצמו, וייתכן שיש כמה), אחר כך ההעלאה החודשית של
// PRO MAX (מתחדשת מעצמה), ורק אם אלה לא מכסים את הקובץ - את הרשאת האדמין החד-פעמית.
export async function consumeOversizeGrant(
  profile: QuotaProfile,
  fileSizeBytes: number,
  baseMaxMb: number,
  opts: { privateUpload?: boolean } = {}
): Promise<void> {
  if (fileSizeBytes <= baseMaxMb * 1024 * 1024) return; // נשאר בתוך המכסה הרגילה - לא נצרך כלום

  const admin = createAdminSupabase();
  const credits = profile.referral_size_override_credits ?? 0;

  if (credits > 0 && fileSizeBytes <= REFERRAL.sizeOverrideMb * 1024 * 1024) {
    await admin.from("profiles").update({ referral_size_override_credits: credits - 1 }).eq("id", profile.id);
    return;
  }

  if (opts.privateUpload && bigUploadAvailable(profile) && fileSizeBytes <= PRO_MAX.bigUploadMb * 1024 * 1024) {
    await admin.from("profiles").update({ pro_max_big_upload_used_at: new Date().toISOString() }).eq("id", profile.id);
    return;
  }

  if (profile.size_override_mb && profile.size_override_mb > baseMaxMb) {
    await admin.from("profiles").update({ size_override_mb: null }).eq("id", profile.id);
  }
}
