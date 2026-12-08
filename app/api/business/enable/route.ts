import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { businessTrackReleased, isBusinessTrackVisible } from "@/lib/businessTrack";

// פתיחת חשבון עסקי. רק למנויי PRO MAX (מההורדות או מתרומת Ko-fi), וכשהמסלול גלוי למשתמש.
export async function POST() {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user, profile } = result;

  if (!isBusinessTrackVisible(profile, await businessTrackReleased())) {
    return NextResponse.json({ error: "המסלול העסקי עדיין לא זמין" }, { status: 404 });
  }

  if (!profile.is_pro_max) {
    return NextResponse.json({ error: "חשבון עסקי זמין רק למנויי PRO MAX" }, { status: 403 });
  }
  if (profile.role !== "developer" && profile.role !== "admin") {
    return NextResponse.json({ error: "חשבון עסקי זמין רק לחשבון מפתח" }, { status: 403 });
  }
  if (profile.is_business) return NextResponse.json({ ok: true, alreadyBusiness: true });

  const admin = createAdminSupabase();
  await admin
    .from("profiles")
    .update({ is_business: true, business_enabled_at: new Date().toISOString() })
    .eq("id", user.id);
  return NextResponse.json({ ok: true });
}
