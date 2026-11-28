import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";

// המחשבים המחוברים של המשתמש - רשימה וניתוק (מהאתר).
export async function GET() {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });

  const admin = createAdminSupabase();
  const { data, error } = await admin
    .from("api_tokens")
    .select("id, name, created_at, last_used_at, expires_at")
    .eq("user_id", result.user.id)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: `שגיאה: ${error.message}` }, { status: 500 });

  return NextResponse.json({ tokens: data ?? [] });
}

export async function DELETE(request: Request) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });

  const { id } = await request.json().catch(() => ({}));
  if (typeof id !== "string" || !id) return NextResponse.json({ error: "בקשה לא תקינה" }, { status: 400 });

  const admin = createAdminSupabase();
  const { error } = await admin.from("api_tokens").delete().eq("id", id).eq("user_id", result.user.id);
  if (error) return NextResponse.json({ error: `שגיאה: ${error.message}` }, { status: 500 });

  return NextResponse.json({ ok: true });
}
