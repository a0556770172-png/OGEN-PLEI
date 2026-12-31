import { createAdminSupabase } from "./supabase/admin";
import { getAvatarUrl } from "./avatar";
import { memo } from "./memo";
import type { AppRow } from "@/types/database";
import { businessTrackReleased, isBusinessTrackVisible } from "./businessTrack";

// פרטים ציבוריים בלבד (לא חושפים אימייל/טלפון/סטטוס חסימה וכו') - נשלף כאן בצד השרת
// עם ה-admin client (עוקף RLS) ומחזירים ללקוח רק את השדות הבטוחים האלה.
export interface PublicUserSummary {
  id: string;
  username: string;
  role: string;
  is_moderator: boolean;
  is_pro: boolean;
  is_pro_max: boolean;
  avatarUrl: string | null;
  appsCount: number;
  points: number;
  createdAt: string;
  lastSeenAt: string | null;
}

export interface PublicUserDetail extends PublicUserSummary {
  apps: AppRow[];
  notes: string | null;
  displayEmail: string | null;
  mitmachimUrl: string | null;
  points: number;
}

export async function getUsersStats() {
  return memo("users-stats", 30_000, async () => {
    const admin = createAdminSupabase();
    const [{ count: totalUsers }, { count: totalDevelopers }] = await Promise.all([
      admin.from("profiles").select("id", { count: "exact", head: true }),
      admin.from("profiles").select("id", { count: "exact", head: true }).in("role", ["developer", "admin"])
    ]);
    return { totalUsers: totalUsers ?? 0, totalDevelopers: totalDevelopers ?? 0 };
  });
}

// עמוד אחד מרשימת המשתמשים (מהמוניטין הגבוה לנמוך), עם חיפוש לפי שם וסינון "מחוברים כרגע" -
// במקום לשלוף את כל המשתמשים (אלפים) בכל כניסה. ספירת האפליקציות נשלפת רק למשתמשי העמוד.
export async function getPublicUsersPage(opts: {
  offset?: number;
  limit?: number;
  q?: string;
  onlineOnly?: boolean;
}): Promise<{ users: PublicUserSummary[]; total: number }> {
  const admin = createAdminSupabase();
  const limit = Math.min(Math.max(opts.limit ?? 60, 1), 100);
  const offset = Math.max(opts.offset ?? 0, 0);

  let query = admin
    .from("profiles")
    .select("id, username, role, is_moderator, is_pro, is_pro_max, avatar_key, points, created_at, last_seen_at", { count: "exact" });
  const q = opts.q?.trim();
  if (q) query = query.ilike("username", `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  if (opts.onlineOnly) query = query.gte("last_seen_at", new Date(Date.now() - 5 * 60 * 1000).toISOString());

  const { data, count } = await query
    .order("points", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .range(offset, offset + limit - 1);
  const rows = (data ?? []) as any[];

  const appsCountByDev = new Map<string, number>();
  if (rows.length) {
    const ids = rows.map((r) => r.id);
    // אפליקציה שיתופית נספרת לשני השותפים.
    const [{ data: appsData }, { data: partnerApps }] = await Promise.all([
      admin.from("apps").select("developer_id").in("developer_id", ids).neq("status", "archived"),
      admin.from("apps").select("partner_id").in("partner_id", ids).neq("status", "archived")
    ]);
    for (const row of appsData ?? []) {
      appsCountByDev.set(row.developer_id, (appsCountByDev.get(row.developer_id) ?? 0) + 1);
    }
    for (const row of partnerApps ?? []) {
      if (row.partner_id) appsCountByDev.set(row.partner_id, (appsCountByDev.get(row.partner_id) ?? 0) + 1);
    }
  }

  const users = await Promise.all(
    rows.map(async (p) => ({
      id: p.id,
      username: p.username,
      role: p.role,
      is_moderator: p.is_moderator,
      is_pro: p.is_pro,
      is_pro_max: !!p.is_pro_max,
      avatarUrl: await getAvatarUrl(p.avatar_key, p.role),
      appsCount: appsCountByDev.get(p.id) ?? 0,
      points: p.points ?? 0,
      createdAt: p.created_at,
      lastSeenAt: p.last_seen_at
    }))
  );
  return { users, total: count ?? users.length };
}

// PostgREST מחזיר לכל היותר ~1000 שורות בשאילתה אחת (גם בלי limit) - לכן דפדוף עד הסוף,
// אחרת משתמשים (ואפליקציות לספירה) מעבר לתקרה פשוט נעלמו מעמוד המשתמשים (ראו גם lib/admin-data.ts).
const PAGE_SIZE = 1000;
async function fetchAllRows<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null }>): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data } = await query(from, from + PAGE_SIZE - 1);
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return all;
}

// כל המשתמשים, מהמוניטין הגבוה לנמוך.
export async function getPublicUsersList(): Promise<PublicUserSummary[]> {
  const admin = createAdminSupabase();
  const rows = await fetchAllRows<any>((from, to) =>
    admin
      .from("profiles")
      .select("id, username, role, is_moderator, is_pro, is_pro_max, avatar_key, points, created_at, last_seen_at")
      .order("points", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)
  );

  const appsData = await fetchAllRows<{ developer_id: string; partner_id: string | null }>((from, to) =>
    admin.from("apps").select("developer_id, partner_id").neq("status", "archived").order("id").range(from, to)
  );
  const appsCountByDev = new Map<string, number>();
  for (const row of appsData) {
    appsCountByDev.set(row.developer_id, (appsCountByDev.get(row.developer_id) ?? 0) + 1);
    // אפליקציה שיתופית נספרת גם לשותף.
    if (row.partner_id) appsCountByDev.set(row.partner_id, (appsCountByDev.get(row.partner_id) ?? 0) + 1);
  }

  return Promise.all(
    rows.map(async (p) => ({
      id: p.id,
      username: p.username,
      role: p.role,
      is_moderator: p.is_moderator,
      is_pro: p.is_pro,
      is_pro_max: !!p.is_pro_max,
      avatarUrl: await getAvatarUrl(p.avatar_key, p.role),
      appsCount: appsCountByDev.get(p.id) ?? 0,
      points: p.points ?? 0,
      createdAt: p.created_at,
      lastSeenAt: p.last_seen_at
    }))
  );
}

export async function getPublicUserDetail(id: string, viewer?: { role?: string | null } | null): Promise<PublicUserDetail | null> {
  const admin = createAdminSupabase();
  // select("*") - עמיד לכך שמיגרציה 0039 (mitmachim_url) עוד לא רצה.
  const { data: p } = await admin.from("profiles").select("*").eq("id", id).single();
  if (!p) return null;

  let appsQuery = admin
    .from("apps")
    .select("*, developer:profiles!apps_developer_id_fkey(username), partner:profiles!apps_partner_id_fkey(username)")
    .or(`developer_id.eq.${id},partner_id.eq.${id}`)
    .eq("status", "approved");
  // עד לשחרור המסלול העסקי, אפליקציות בתשלום מוצגות בפרופיל הציבורי למנהל בלבד.
  if (!isBusinessTrackVisible(viewer, await businessTrackReleased())) appsQuery = appsQuery.is("price_cents", null);
  else appsQuery = appsQuery.is("sales_frozen_at", null);
  const { data: appsData } = await appsQuery.order("created_at", { ascending: false });

  return {
    id: p.id,
    username: p.username,
    role: p.role,
    is_moderator: p.is_moderator,
    is_pro: p.is_pro,
    is_pro_max: !!p.is_pro_max,
    // תוקן: היה חסר p.role - בלעדיו המנהל בפועל לא קיבל את לוגו האתר כתמונת פרופיל ברירת
    // מחדל כאן (ראו lib/avatar.ts), בניגוד לשני הקריאות האחרות ב-lib/users-data.ts.
    avatarUrl: await getAvatarUrl(p.avatar_key, p.role),
    appsCount: (appsData ?? []).length,
    createdAt: p.created_at,
    lastSeenAt: p.last_seen_at,
    apps: (appsData as AppRow[]) ?? [],
    notes: p.notes ?? null,
    // תגית המייל מוצגת רק אם בעל החשבון בחר להציג אותה - שדה נפרד לגמרי מהמייל האמיתי שנרשם בו
    displayEmail: p.show_email_tag && p.display_email ? p.display_email : null,
    mitmachimUrl: (p as any).mitmachim_url ?? null,
    points: p.points ?? 0
  };
}
