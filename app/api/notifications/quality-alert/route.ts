import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { QUALITY_MAX_DOWNLOADS } from "@/lib/qualityAlertOptions";

// הסף של המשתמש המחובר להתראות על אפליקציות חדשות. alert=null = כבוי.
export async function GET() {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });

  const admin = createAdminSupabase();
  const { data, error } = await admin
    .from("quality_alerts")
    .select("min_rating, min_downloads")
    .eq("user_id", result.user.id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: `שגיאה: ${error.message}` }, { status: 500 });

  return NextResponse.json({
    alert: data
      ? { minRating: data.min_rating === null ? null : Number(data.min_rating), minDownloads: data.min_downloads }
      : null
  });
}

export async function PUT(request: Request) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });

  const body = await request.json().catch(() => ({}));
  const minRating = body?.minRating ?? null;
  const minDownloads = body?.minDownloads ?? null;

  if (minRating !== null && !(typeof minRating === "number" && minRating >= 1 && minRating <= 5)) {
    return NextResponse.json({ error: "דירוג מינימלי חייב להיות בין 1 ל-5" }, { status: 400 });
  }
  if (minDownloads !== null && !(Number.isInteger(minDownloads) && minDownloads >= 1 && minDownloads <= QUALITY_MAX_DOWNLOADS)) {
    return NextResponse.json({ error: "מספר הורדות לא תקין" }, { status: 400 });
  }
  if (minRating === null && minDownloads === null) {
    return NextResponse.json({ error: "יש לבחור לפחות תנאי אחד: דירוג או מספר הורדות" }, { status: 400 });
  }

  const admin = createAdminSupabase();
  // created_at לא נשלח בכוונה - בעדכון ספים הוא נשאר מרגע ההפעלה הראשונה.
  const { error } = await admin
    .from("quality_alerts")
    .upsert({ user_id: result.user.id, min_rating: minRating, min_downloads: minDownloads }, { onConflict: "user_id" });
  if (error) return NextResponse.json({ error: `שגיאה: ${error.message}` }, { status: 500 });

  return NextResponse.json({ ok: true });
}

export async function DELETE() {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });

  const admin = createAdminSupabase();
  const { error } = await admin.from("quality_alerts").delete().eq("user_id", result.user.id);
  if (error) return NextResponse.json({ error: `שגיאה: ${error.message}` }, { status: 500 });

  return NextResponse.json({ ok: true });
}
