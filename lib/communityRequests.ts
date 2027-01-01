import { createAdminSupabase } from "./supabase/admin";

// כמה זמן יש למתנדב לסמן "בוצעה" אחרי שלקח בקשה. אחרי זה הבקשה משתחררת וחוזרת להיות
// פתוחה לכל המשתמשים (בקשה שכבר סומנה וממתינה לאישור צוות - לא משתחררת, היא אצל הצוות).
export const CLAIM_TTL_DAYS = 7;
const CLAIM_TTL_MS = CLAIM_TTL_DAYS * 24 * 60 * 60 * 1000;

// שחרור "עצל": נקרא בכל טעינה של לוח הבקשות ולפני כל פעולה על בקשה, כך שאין צורך ב-cron
// נפרד - ברגע שמישהו מסתכל על הלוח, כל התנדבות שפג תוקפה כבר משוחררת. המתנדב מקבל התראה.
export async function releaseStaleClaims(): Promise<void> {
  const admin = createAdminSupabase();
  const cutoff = new Date(Date.now() - CLAIM_TTL_MS).toISOString();

  const { data: stale } = await admin
    .from("community_requests")
    .select("id, title, claimed_by")
    .eq("status", "claimed")
    .lt("claimed_at", cutoff);
  if (!stale || stale.length === 0) return;

  // התנאים חוזרים גם בעדכון עצמו, כדי לא לשחרר בקשה שבינתיים סומנה כבוצעה.
  const { data: released } = await admin
    .from("community_requests")
    .update({ status: "open", claimed_by: null, claimed_at: null, updated_at: new Date().toISOString() })
    .in("id", stale.map((r) => r.id))
    .eq("status", "claimed")
    .lt("claimed_at", cutoff)
    .select("id");
  const releasedIds = new Set((released ?? []).map((r) => r.id));

  const notices = stale
    .filter((r) => releasedIds.has(r.id) && r.claimed_by)
    .map((r) => ({
      user_id: r.claimed_by as string,
      kind: "community_claim_expired",
      title: `ההתנדבות שלך ל"${r.title}" שוחררה`,
      body: `עבר שבוע בלי סימון "בוצעה", והבקשה חזרה להיות פתוחה לכולם. אפשר להתנדב אליה שוב.`,
      url: "/community"
    }));
  if (notices.length > 0) await admin.from("user_notifications").insert(notices);
}

type FulfillRow = {
  id: string;
  title: string;
  status: string;
  created_at: string;
  claimed_by: string | null;
  fulfilled_by: string | null;
  fulfilled_app_id: string | null;
};

const normalizeName = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

// לאיזו תוכנה בחנות מוביל הכפתור "לצפייה בתוכנה" בכל בקשה (מזהה בקשה -> מזהה אפליקציה).
// קישור שנשמר על הבקשה קודם. בקשות בלי קישור (למשל כאלה שבוצעו לפני שאפשר היה לבחור תוכנה):
// מחפשים בין מה שהמתנדב העלה אחרי פתיחת הבקשה תוכנה ששמה תואם לשם הבקשה - ורק אם יש בדיוק אחת.
export async function resolveFulfilledApps(rows: FulfillRow[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const done = rows.filter((r) => r.status === "fulfilled" || r.status === "pending_review");
  if (done.length === 0) return result;
  const admin = createAdminSupabase();

  const linkedIds = [...new Set(done.map((r) => r.fulfilled_app_id).filter(Boolean))] as string[];
  const live = new Set<string>();
  if (linkedIds.length > 0) {
    const { data } = await admin.from("apps").select("id").in("id", linkedIds).eq("status", "approved");
    for (const a of data ?? []) live.add(a.id);
  }

  const unlinked: FulfillRow[] = [];
  for (const r of done) {
    if (r.fulfilled_app_id && live.has(r.fulfilled_app_id)) result.set(r.id, r.fulfilled_app_id);
    else if (!r.fulfilled_app_id) unlinked.push(r);
  }

  const uploaders = [...new Set(unlinked.flatMap((r) => [r.claimed_by, r.fulfilled_by]).filter(Boolean))] as string[];
  if (uploaders.length === 0) return result;
  const { data: apps } = await admin
    .from("apps")
    .select("id, name, developer_id, created_at")
    .in("developer_id", uploaders)
    .eq("status", "approved")
    .is("price_cents", null);

  for (const r of unlinked) {
    const title = normalizeName(r.title);
    if (title.length < 3) continue;
    const matches = (apps ?? []).filter((a) => {
      if (a.developer_id !== r.claimed_by && a.developer_id !== r.fulfilled_by) return false;
      if (new Date(a.created_at) < new Date(r.created_at)) return false;
      const name = normalizeName(a.name);
      return name.length >= 3 && (title.includes(name) || name.includes(title));
    });
    if (matches.length === 1) result.set(r.id, matches[0].id);
  }
  return result;
}
