import { createAdminSupabase } from "./supabase/admin";
import { getAvatarUrl } from "./avatar";
import { memo } from "./memo";

export interface SiteReviewRow {
  id: string;
  username: string;
  avatarUrl: string | null;
  rating: number;
  comment: string | null;
  created_at: string;
  role: string;
  isPro: boolean;
  isProMax: boolean;
  hidden: boolean;
  autoHidden: boolean;
  moderationReason: string | null;
  likeCount: number;
}

export interface SiteReviewsData {
  reviews: SiteReviewRow[];
  count: number;
  avg: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

export async function getSiteReviews(opts: { includeHidden?: boolean } = {}): Promise<SiteReviewsData & { hidden?: boolean[] }> {
  // התצוגה הציבורית זהה לכולם - משותפת ל-15 שניות. תצוגת הצוות (כולל מוסתרות) תמיד טרייה.
  if (opts.includeHidden) return loadSiteReviews(opts);
  return memo("site-reviews", 15_000, () => loadSiteReviews(opts));
}

async function loadSiteReviews(opts: { includeHidden?: boolean } = {}): Promise<SiteReviewsData & { hidden?: boolean[] }> {
  const admin = createAdminSupabase();
  let q = admin
    .from("site_reviews")
    .select("id, rating, comment, hidden, auto_hidden, moderation_reason, created_at, user:profiles!site_reviews_user_id_fkey(username, avatar_key, role, is_pro, is_pro_max)")
    .order("created_at", { ascending: false })
    .limit(300);
  if (!opts.includeHidden) q = q.eq("hidden", false);
  const { data } = await q;

  const rows = (data ?? []) as any[];

  // ספירת לייקים לכל ביקורת
  const likeCounts = new Map<string, number>();
  if (rows.length) {
    // בדפים של 1000 - PostgREST מחזיר עד 1000 שורות לשאילתה, ומעבר לזה לייקים פשוט לא נספרו
    const ids = rows.map((r) => r.id);
    for (let from = 0; ; from += 1000) {
      const { data: likes } = await admin
        .from("site_review_likes")
        .select("review_id")
        .in("review_id", ids)
        .order("review_id")
        .order("user_id")
        .range(from, from + 999);
      for (const l of likes ?? []) likeCounts.set(l.review_id, (likeCounts.get(l.review_id) ?? 0) + 1);
      if (!likes || likes.length < 1000) break;
    }
  }
  const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  for (const r of rows) {
    distribution[r.rating] = (distribution[r.rating] ?? 0) + 1;
    sum += r.rating;
  }

  const reviews: SiteReviewRow[] = await Promise.all(
    rows.map(async (r) => ({
      id: r.id,
      username: r.user?.username ?? "משתמש",
      avatarUrl: await getAvatarUrl(r.user?.avatar_key ?? null, r.user?.role),
      rating: r.rating,
      comment: r.comment,
      created_at: r.created_at,
      role: r.user?.role ?? "user",
      isPro: !!r.user?.is_pro,
      isProMax: !!r.user?.is_pro_max,
      hidden: !!r.hidden,
      autoHidden: !!r.auto_hidden,
      moderationReason: r.moderation_reason ?? null,
      likeCount: likeCounts.get(r.id) ?? 0
    }))
  );

  return {
    reviews,
    count: rows.length,
    avg: rows.length ? Math.round((sum / rows.length) * 10) / 10 : 0,
    distribution: distribution as SiteReviewsData["distribution"]
  };
}

export async function getMySiteReview(userId: string): Promise<{ rating: number; comment: string | null } | null> {
  const admin = createAdminSupabase();
  const { data } = await admin.from("site_reviews").select("rating, comment").eq("user_id", userId).maybeSingle();
  return data ? { rating: data.rating, comment: data.comment } : null;
}

// אילו ביקורות המשתמש הנוכחי סימן בלייק.
export async function getMyLikedReviews(userId: string): Promise<string[]> {
  const admin = createAdminSupabase();
  const { data } = await admin.from("site_review_likes").select("review_id").eq("user_id", userId);
  return (data ?? []).map((r) => r.review_id);
}
