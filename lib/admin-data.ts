import { createAdminSupabase } from "./supabase/admin";
import type { AppRow, Profile, ProRequest, UserDeletionRequest, BanAppeal, ReferralEvent } from "@/types/database";
import { hasReviewPriority } from "./reviewPriority";

export async function getReviewQueueApps(): Promise<AppRow[]> {
  const admin = createAdminSupabase();
  const { data } = await admin
    .from("apps")
    .select("*, developer:profiles!apps_developer_id_fkey(username, email, is_pro_max), partner:profiles!apps_partner_id_fkey(username, is_pro_max)")
    .in("status", ["pending"])
    .order("created_at", { ascending: true });
  // קדימות בבדיקה ל-PRO MAX: ההעלאות הפרטיות שלהם ראשונות, ובתוך כל קבוצה לפי סדר ההגעה.
  const apps = (data as unknown as AppRow[]) ?? [];
  return apps.sort((a, b) => Number(hasReviewPriority(b)) - Number(hasReviewPriority(a)));
}

// עמודות apps בלי description_html (פוסט הפרסום המלא) - הוא לא נחוץ ברשימות הניהול
// (נטען בעריכה בלבד), אבל יכול להגיע למגה-בייטים לכל שורה; select("*") היה מעביר אותו
// מה-DB לכל שורה בכל טעינת דשבורד ניהול, רק כדי למחוק אותו ב-JS אחרי. רשימה מפורשת =
// אותם נתונים בפועל, בלי להוריד את העמודה הכבדה הזו מה-DB בכלל.
const ADMIN_APP_COLUMNS =
  "id, developer_id, partner_id, name, short_description, version, category, icon_key, file_key, file_name, file_size_bytes, status, review_note, reviewed_by, reviewed_at, downloads_count, created_at, updated_at, download_paused, download_paused_until, admin_note, admin_note_at, min_android_version, source, developer_name, offline_support, pinned, pinned_at, was_published, description, file_path, file_size_mb, icon_path, rejection_reason, platform_override, published_at, published_version, last_updated_at, package_name, slug, screenshot_keys, video_key, price_cents, delivery_type";

// אותו טיפול בדיוק כמו ב-getAllProfiles (ראו ההסבר שם) - "כל האפליקציות" בניהול חייב
// לדפדף בעצמו כדי לא להיחתך בתקרת השורות של PostgREST ברגע שיש מעל 1000 אפליקציות/תוכנות.
export async function getAllAppsForAdmin(): Promise<AppRow[]> {
  const admin = createAdminSupabase();
  const all: AppRow[] = [];
  let from = 0;
  for (;;) {
    const { data } = await admin
      .from("apps")
      .select(`${ADMIN_APP_COLUMNS}, developer:profiles!apps_developer_id_fkey(username, email, is_pro_max), partner:profiles!apps_partner_id_fkey(username)`)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (!data || data.length === 0) break;
    all.push(...(data as unknown as AppRow[]).map((row) => ({ ...row, description_html: "" })));
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return all;
}

// חשוב: PostgREST (גם ב-Supabase עצמו, וגם בהתקנה עצמית כמו כאן) מגביל כברירת מחדל את
// כמות השורות שמוחזרות בשאילתה בודדת (בד"כ 1000) - גם בלי .limit() מפורש בקוד. עם select("*")
// רגיל וסדר לפי created_at יורד, זה אומר שברגע שיש יותר מהתקרה הזו משתמשים רשומים, כל
// המשתמשים הישנים יותר פשוט נעלמים משם - כולל מחיפוש בניהול משתמשים (בדיוק הבאג שדווח).
// הפתרון: לדפדף בעצמנו עם .range() עד שמתקבל עמוד לא מלא, כדי לקבל תמיד את כל השורות
// בפועל, ללא תלות בתקרה שמוגדרת בצד השרת.
const PAGE_SIZE = 1000;

export async function getAllProfiles(): Promise<Profile[]> {
  const admin = createAdminSupabase();
  const all: Profile[] = [];
  let from = 0;
  for (;;) {
    const { data } = await admin
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (!data || data.length === 0) break;
    all.push(...(data as Profile[]));
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return all;
}

export async function getPendingProRequests(): Promise<ProRequest[]> {
  const admin = createAdminSupabase();
  const { data } = await admin
    .from("pro_requests")
    .select("*, developer:profiles!pro_requests_developer_id_fkey(username, email, points)")
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  return (data as unknown as ProRequest[]) ?? [];
}

export async function getPendingSuggestionsCount(): Promise<number> {
  const admin = createAdminSupabase();
  const { count } = await admin
    .from("app_suggestions")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  return count ?? 0;
}

// טיקטים "פתוחים" שההודעה האחרונה בהם נשלחה ע"י המשתמש (כלומר עדיין ממתינים לתגובת צוות) -
// זה מדויק יותר מסתם "סטטוס פתוח", כי טיקט פתוח שהצוות כבר ענה בו אחרון לא דורש טיפול דחוף.
export async function getTicketsNeedingReplyCount(): Promise<number> {
  const admin = createAdminSupabase();
  const { data: openTickets } = await admin.from("tickets").select("id").eq("status", "open");
  const ids = (openTickets ?? []).map((t) => t.id);
  if (ids.length === 0) return 0;

  const { data: messages } = await admin
    .from("ticket_messages")
    .select("ticket_id, sender_role, created_at")
    .in("ticket_id", ids)
    .order("created_at", { ascending: false });

  const latestByTicket = new Map<string, string>();
  for (const m of messages ?? []) {
    if (!latestByTicket.has(m.ticket_id)) latestByTicket.set(m.ticket_id, m.sender_role);
  }
  return [...latestByTicket.values()].filter((role) => role === "user").length;
}

// בקשות מחיקת משתמש שהוגשו ע"י צוות פיקוח וממתינות לאישור/דחייה של מנהל בפועל בלבד.
export async function getPendingDeletionRequests(): Promise<UserDeletionRequest[]> {
  const admin = createAdminSupabase();
  const { data } = await admin
    .from("user_deletion_requests")
    .select("*, target:profiles!user_deletion_requests_target_user_id_fkey(username, email, role), requester:profiles!user_deletion_requests_requested_by_fkey(username, email)")
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  return (data as unknown as UserDeletionRequest[]) ?? [];
}

// ועדות שנפתחו אוטומטית (בלי אישור מנהל, כי שני חברי צוות ביקשו תוך 24 שעות) ועדיין פתוחות -
// אלה "קופצות" למנהל כהתראה, כדי שיידע שמשהו דורש תשומת לב דחופה מהצוות.
export async function getOpenAutoApprovedCouncilCount(): Promise<number> {
  const admin = createAdminSupabase();
  const { count } = await admin
    .from("council_threads")
    .select("id", { count: "exact", head: true })
    .eq("status", "open")
    .eq("auto_approved", true);
  return count ?? 0;
}

export async function getPendingDeletionRequestsCount(): Promise<number> {
  const admin = createAdminSupabase();
  const { count } = await admin
    .from("user_deletion_requests")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  return count ?? 0;
}

// שלוש הפונקציות הבאות הן גרסאות "ספירה בלבד" (בלי לשלוף שורות מלאות) - נועדו לשימוש
// ב-endpoint קליל שנסרק לעיתים קרובות (כל דקה) ע"י תוסף הכרום/אפליקציית האנדרואיד של
// הצוות, כדי שלא נשלוף כל פעם כמויות מיותרות של דאטה רק כדי לספור.
export async function getPendingReviewCount(): Promise<number> {
  const admin = createAdminSupabase();
  const { count } = await admin
    .from("apps")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  // כולל גרסאות חדשות שממתינות לאישור (הן מופיעות באותה לשונית "בדיקת פרסום")
  return (count ?? 0) + (await getPendingVersionProposalsCount());
}

export async function getPendingProRequestsCount(): Promise<number> {
  const admin = createAdminSupabase();
  const { count } = await admin
    .from("pro_requests")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  return count ?? 0;
}

// דיווחי כפילות ממתינים (לשונית "כפילויות"). אם מיגרציה 0067 עוד לא רצה - מחזירים 0.
export async function getPendingDuplicateReportsCount(): Promise<number> {
  const admin = createAdminSupabase();
  const { count, error } = await admin
    .from("duplicate_reports")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  return error ? 0 : count ?? 0;
}

export async function getPendingAppReportsCount(): Promise<number> {
  const admin = createAdminSupabase();
  const { count } = await admin
    .from("app_reports")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  return count ?? 0;
}

// כל ערעורי החסימה (כולל כאלה שכבר טופלו) - מוצג לצוות בטאב "ערעורי חסימה", ממוין כך
// שהכי עדכני (כולל הודעה חדשה שהמשתמש הוסיף אחרי תגובת צוות) עולה קודם.
export async function getBanAppeals(): Promise<BanAppeal[]> {
  const admin = createAdminSupabase();
  const { data } = await admin
    .from("ban_appeals")
    .select("*, user:profiles!ban_appeals_user_id_fkey(*)")
    .order("updated_at", { ascending: false });
  return (data as unknown as BanAppeal[]) ?? [];
}

export async function getPendingBanAppealsCount(): Promise<number> {
  const admin = createAdminSupabase();
  const { count } = await admin
    .from("ban_appeals")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  return count ?? 0;
}

// בקשות קהילה שמתנדב/מבקש סימן "בוצעה" וממתינות לאישור צוות (ראו app/api/community-requests/[id]).
export async function getPendingCommunityReviewCount(): Promise<number> {
  const admin = createAdminSupabase();
  const { count } = await admin
    .from("community_requests")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending_review");
  return count ?? 0;
}

// כל אירועי ההפניה (Referral) - לטאב "הפניות" בפאנל הניהול. הכי חדש קודם.
export async function getReferralEvents(): Promise<ReferralEvent[]> {
  const admin = createAdminSupabase();
  const { data } = await admin
    .from("referral_events")
    .select(
      "*, referrer:profiles!referral_events_referrer_id_fkey(id, username, email), referred:profiles!referral_events_referred_user_id_fkey(id, username, email)"
    )
    .order("created_at", { ascending: false })
    .limit(500);
  return (data as unknown as ReferralEvent[]) ?? [];
}

// גרסאות חדשות שממתינות לאישור (עדכון פרטי של בעלים, או "עדכן את האפליקציה" ציבורי).
// אם מיגרציה 0066 עוד לא רצה - הטבלה לא קיימת, ופשוט מחזירים 0.
export async function getPendingVersionProposalsCount(): Promise<number> {
  const admin = createAdminSupabase();
  const { count, error } = await admin
    .from("app_version_proposals")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  return error ? 0 : count ?? 0;
}
