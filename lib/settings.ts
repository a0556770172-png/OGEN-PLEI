import { createAdminSupabase } from "@/lib/supabase/admin";
import { memo } from "@/lib/memo";

export interface SiteSettings {
  require_email_verification: boolean;
  forum_button_visible: boolean;
  // null = עדיין לא נערך ידנית ע"י הצוות - יוצג lib/siteRulesDefault.ts כברירת מחדל.
  site_rules_html: string | null;
  site_rules_version: number;
  site_rules_update_note: string | null;
  // מסלול עסקי (מיגרציה 0091): כבוי = גלוי רק למנהל.
  business_track_released: boolean;
}

// שליפת הגדרות האתר הגלובליות (שורה אחת בלבד בטבלה) - משמש קומפוננטות שרת.
export async function getSiteSettingsServer(): Promise<SiteSettings> {
  return memo("site-settings", 15_000, loadSiteSettings);
}

async function loadSiteSettings(): Promise<SiteSettings> {
  const admin = createAdminSupabase();
  const { data } = await admin
    .from("site_settings")
    .select("require_email_verification, forum_button_visible, site_rules_html, site_rules_version, site_rules_update_note, business_track_released")
    .eq("id", true)
    .single();
  return {
    require_email_verification: data?.require_email_verification ?? false,
    forum_button_visible: data?.forum_button_visible ?? false,
    site_rules_html: data?.site_rules_html ?? null,
    site_rules_version: data?.site_rules_version ?? 1,
    site_rules_update_note: data?.site_rules_update_note ?? null,
    business_track_released: data?.business_track_released ?? false
  };
}
