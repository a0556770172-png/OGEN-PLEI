import { createAdminSupabase } from "@/lib/supabase/admin";

// המסלול העסקי גלוי רק למנהל, עד שהמנהל משחרר אותו לכולם מדף הניהול.
// כל נקודת כניסה לתשלומים/חשבון עסקי/מחיר בהעלאה/מדף הפרימיום בודקת את זה.
export async function businessTrackReleased(): Promise<boolean> {
  const admin = createAdminSupabase();
  const { data } = await admin.from("site_settings").select("business_track_released").eq("id", true).single();
  return data?.business_track_released === true;
}

export function isBusinessTrackVisible(profile: { role?: string | null } | null | undefined, released: boolean): boolean {
  return released || profile?.role === "admin";
}
