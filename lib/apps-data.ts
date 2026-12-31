import { createServerSupabase } from "./supabase/server";
import { createAdminSupabase } from "./supabase/admin";
import { publicAssetUrl } from "./r2";
import type { AppRow } from "@/types/database";
import { isUuid } from "./appPath";
import { memo } from "./memo";
import { isApk } from "./appKind";
import { businessTrackReleased } from "./businessTrack";

// PostgREST מחזיר לכל היותר 1000 שורות לשאילתה אחת (גם בלי limit בקוד) - ולכן ברגע שהיו באתר
// יותר מ-1000 אפליקציות, עמוד הבית הציג רק 1000. דפדוף עם range() עד עמוד לא מלא מחזיר את כולן.
// המיון חייב להסתיים בעמודה ייחודית (id), אחרת שורות עם ערכים זהים עלולות לדלג/להיכפל בין העמודים.
const PAGE = 1000;
async function fetchAllPages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>
): Promise<{ data: T[]; error: unknown }> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) return { data: all, error };
    const rows = (data ?? []) as T[];
    all.push(...rows);
    if (rows.length < PAGE) break;
  }
  return { data: all, error: null };
}

export async function getApprovedApps(): Promise<AppRow[]> {
  const supabase = createServerSupabase();
  // אפליקציות נעוצות ע"י מנהל (pinned) קודם - החדשה שבהן ראשונה - ואז השאר לפי מועד הפרסום
  // האחרון (published_at): אפליקציה שקיבלה גרסה חדשה מאושרת עולה למעלה כאילו היא חדשה.
  const { data, error } = await fetchAllPages<AppRow>((from, to) =>
    supabase
      .from("apps")
      .select("*, developer:profiles!apps_developer_id_fkey(username), partner:profiles!apps_partner_id_fkey(username)")
      .eq("status", "approved")
      .order("pinned", { ascending: false })
      .order("pinned_at", { ascending: false, nullsFirst: false })
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to)
  );

  // עמידות: אם עמודות הנעיצה עדיין לא קיימות (המיגרציה 0033 לא הורצה במסד) - המיון לעיל
  // נכשל. במקרה כזה נופלים חזרה למיון הרגיל לפי תאריך בלבד, כדי שהעמוד הראשי לא יישבר.
  if (error) {
    const { data: fallback } = await fetchAllPages<AppRow>((from, to) =>
      supabase
        .from("apps")
        .select("*, developer:profiles!apps_developer_id_fkey(username)")
        .eq("status", "approved")
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to)
    );
    return fallback;
  }

  return data;
}

// מצמצם אפליקציה למה שכרטיס בעמוד הבית באמת צריך: בלי שדות ריקים/שקריים ובלי מה שנטען רק בפתיחת החלונית
// (פוסט, צילומי מסך, סרטון) או כפול (icon_key - הכתובת כבר נשלחת כ-iconUrl). קטן פי כמה ברשימה של מאות.
const CARD_DROP_KEYS = new Set(["icon_key", "updated_at", "published_at", "package_name", "pinned_at", "screenshot_keys", "video_key", "description_html"]);
export function slimForCard(app: AppRow): AppRow {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(app)) {
    if (v === null || v === undefined || v === false || CARD_DROP_KEYS.has(k)) continue;
    if (k === "file_key" && app.file_name) continue;
    out[k] = v;
  }
  return out as unknown as AppRow;
}

// רשימת הכרטיסים בעמוד הבית: רק העמודות שהכרטיס והחלונית באמת משתמשים בהן - בלי פוסט הפרסום
// המלא (description_html, שהיה רוב משקל הדף - מגה-בייטים). הפוסט נטען בנפרד כשהחלונית נפתחת
// (api/apps/[id]/description) והחיפוש בתוכנו נעשה בשרת (api/apps/search). התוצאה משותפת בין
// גולשים ל-10 שניות.
const LITE_COLUMNS =
  "id, developer_id, partner_id, name, short_description, version, category, icon_key, file_name, file_key, file_size_bytes, min_android_version, status, downloads_count, platform_override, download_paused, download_paused_until, source, developer_name, offline_support, pinned, pinned_at, last_updated_at, published_at, created_at, updated_at, slug, screenshot_keys, video_key, package_name, price_cents, delivery_type, sales_frozen_at";

// שאילתת השרת עצמה (admin) - התוצאה משותפת לכל הגולשים, ולכן לא תלויה בהרשאות של מי שפתח אותה
// ראשון. נחשפים בה רק שדות ציבוריים (שם המפתח מוצג ממילא ברשימת המשתמשים).
export async function getApprovedAppsLite(): Promise<AppRow[]> {
  return memo("apps:approved-lite", 20_000, async () => {
    const supabase = createAdminSupabase();
    const { data, error } = await fetchAllPages<AppRow>((from, to) =>
      supabase
        .from("apps")
        .select(`${LITE_COLUMNS}, developer:profiles!apps_developer_id_fkey(username), partner:profiles!apps_partner_id_fkey(username)`)
        .eq("status", "approved")
        .order("pinned", { ascending: false })
        .order("pinned_at", { ascending: false, nullsFirst: false })
        .order("published_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to)
    );
    // עמידות: אם עמודה חסרה (מיגרציה שעוד לא רצה) - חוזרים לשליפה המלאה הישנה
    if (error) return getApprovedApps();
    // עד לשחרור המסלול העסקי, אפליקציות בתשלום לא מופיעות בחנות (המנהל רואה אותן ב-/premium וב-/business).
    const visible = (await businessTrackReleased()) ? data.filter((a) => !a.sales_frozen_at) : data.filter((a) => a.price_cents == null);
    return visible.map((a) => ({ ...a, description_html: "" }));
  });
}

// כרטיסי עמוד הבית המוכנים (מצומצמים + כתובת אייקון) וסיכומים - משותפים לכל הגולשים ול-api/apps/rest,
// כדי שלא נבנה מחדש מערך של אלפי כרטיסים בכל צפייה בעמוד הבית.
export type HomeCard = { app: AppRow; iconUrl: string | null };
export async function getHomeCards(): Promise<{ cards: HomeCard[]; total: number; apkCount: number; totalDownloads: number }> {
  return memo("apps:home-cards", 20_000, async () => {
    const apps = await getApprovedAppsLite();
    const cards = apps.map((app) => ({ app: slimForCard(app), iconUrl: iconUrlSync(app.icon_key) }));
    return {
      cards,
      total: apps.length,
      apkCount: apps.filter((a) => isApk(a)).length,
      totalDownloads: apps.reduce((sum, a) => sum + (a.downloads_count ?? 0), 0)
    };
  });
}

// אפליקציות בתשלום שאושרו כשהמסלול העסקי עוד סגור: מוצגות בעמוד הבית למנהל בלבד. מוחזרות בנפרד
// ולא בתוך getHomeCards, כי הרשימה ההיא (וגם api/apps/rest) משותפת ונשמרת במטמון לכל הגולשים.
export async function getAdminPreviewCards(profile: { role?: string | null } | null | undefined): Promise<HomeCard[]> {
  if (profile?.role !== "admin" || (await businessTrackReleased())) return [];
  const { data } = await createAdminSupabase()
    .from("apps")
    .select(`${LITE_COLUMNS}, developer:profiles!apps_developer_id_fkey(username), partner:profiles!apps_partner_id_fkey(username)`)
    .eq("status", "approved")
    .not("price_cents", "is", null)
    .is("sales_frozen_at", null)
    .order("created_at", { ascending: false })
    .limit(200);
  return ((data ?? []) as unknown as AppRow[]).map((app) => ({ app: { ...slimForCard(app), admin_preview: true }, iconUrl: iconUrlSync(app.icon_key) }));
}

const APP_FULL_SELECT = "*, developer:profiles!apps_developer_id_fkey(username, points, is_pro), partner:profiles!apps_partner_id_fkey(username)";
const APP_FULL_SELECT_LEGACY = "*, developer:profiles!apps_developer_id_fkey(username, points, is_pro)";

export async function getAppById(id: string): Promise<AppRow | null> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase.from("apps").select(APP_FULL_SELECT).eq("id", id).single();
  if (!error) return (data as unknown as AppRow) ?? null;
  // עמידות: לפני מיגרציה 0084 (שותפים) אין עמודת partner_id - שליפה בלי השותף.
  const { data: legacy } = await supabase.from("apps").select(APP_FULL_SELECT_LEGACY).eq("id", id).single();
  return (legacy as unknown as AppRow) ?? null;
}

// מקבל id (קישורים ישנים) או slug (/apps/com.myapp או /apps/UserName/myapp).
export async function getAppByKey(key: string): Promise<AppRow | null> {
  if (isUuid(key)) return getAppById(key);
  const supabase = createServerSupabase();
  const { data, error } = await supabase.from("apps").select(APP_FULL_SELECT).eq("slug", key.toLowerCase()).maybeSingle();
  if (!error) return (data as unknown as AppRow) ?? null;
  const { data: legacy } = await supabase.from("apps").select(APP_FULL_SELECT_LEGACY).eq("slug", key.toLowerCase()).maybeSingle();
  return (legacy as unknown as AppRow) ?? null;
}

// עמוד אפליקציה לאורח (בלי עוגיית התחברות): אפליקציה מאושרת זהה לכל האורחים, ולכן נשלפת פעם
// אחת לכמה שניות ולא בכל צפייה. משתמש מחובר (בעלים/צוות שרואים מיד את מה שערכו) תמיד מקבל
// שליפה טרייה דרך getAppByKey. מחזיר null אם האפליקציה לא מאושרת - ואז נופלים לשליפה הרגילה.
export async function getApprovedAppByKeyCached(key: string): Promise<AppRow | null> {
  const k = isUuid(key) ? key : key.toLowerCase();
  return memo(`app-page:${k}`, 10_000, async () => {
    const admin = createAdminSupabase();
    const col = isUuid(k) ? "id" : "slug";
    const { data, error } = await admin.from("apps").select(APP_FULL_SELECT).eq(col, k).eq("status", "approved").maybeSingle();
    if (!error) {
      const row = (data as unknown as AppRow) ?? null;
      // עד לשחרור המסלול העסקי אורח לא רואה אפליקציה בתשלום (גם לא את השם בכותרת הדף)
      return row?.price_cents != null && !(await businessTrackReleased()) ? null : row;
    }
    const { data: legacy } = await admin.from("apps").select(APP_FULL_SELECT_LEGACY).eq(col, k).eq("status", "approved").maybeSingle();
    return (legacy as unknown as AppRow) ?? null;
  });
}

function iconUrlSync(iconKey: string | null): string | null {
  if (!iconKey) return null;
  try {
    return publicAssetUrl(iconKey);
  } catch {
    return null;
  }
}

export async function getIconUrl(iconKey: string | null): Promise<string | null> {
  if (!iconKey) return null;
  try {
    return publicAssetUrl(iconKey);
  } catch {
    return null;
  }
}
