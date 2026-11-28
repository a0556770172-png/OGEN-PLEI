import { createAdminSupabase } from "./supabase/admin";
import { notifyUsers } from "./notifications";
import { QUALITY_MIN_RATINGS } from "./qualityAlertOptions";

// נקרא אחרי הורדה או דירוג: אם אפליקציה חדשה עברה עכשיו את הסף של מישהו - הוא מקבל התראה
// (פעם אחת לכל אפליקציה, נאכף ב-claim_quality_alerts בבסיס הנתונים).
export async function notifyQualityThresholds(appId: string): Promise<void> {
  const admin = createAdminSupabase();
  const { data, error } = await admin.rpc("claim_quality_alerts", { p_app_id: appId, p_min_ratings: QUALITY_MIN_RATINGS });
  if (error) {
    console.error("quality alerts failed", error.message);
    return;
  }
  const userIds = (data ?? []) as string[];
  if (userIds.length === 0) return;

  const [{ data: app }, { data: reviews }] = await Promise.all([
    admin.from("apps").select("name, downloads_count").eq("id", appId).maybeSingle(),
    admin.from("app_reviews").select("rating").eq("app_id", appId)
  ]);
  if (!app) return;

  const parts = [`${app.downloads_count} הורדות`];
  const ratings = reviews ?? [];
  if (ratings.length >= QUALITY_MIN_RATINGS) {
    const average = ratings.reduce((sum, r) => sum + r.rating, 0) / ratings.length;
    parts.push(`דירוג ${average.toFixed(1)} מתוך 5`);
  }

  await notifyUsers(userIds, {
    kind: "app_quality",
    title: `אפליקציה חדשה עברה את הסף שלך: ${app.name}`,
    body: parts.join(" · "),
    url: `/apps/${appId}`
  });
}
