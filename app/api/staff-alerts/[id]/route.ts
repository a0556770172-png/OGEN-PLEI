import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";

// המנהל מסמן התראה "טופלה" (או מחזיר ל"פתוחה"), עם הערה אופציונלית שהשולח רואה.
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { profile } = result;
  if (profile.role !== "admin") return NextResponse.json({ error: "רק המנהל" }, { status: 403 });

  const { handled, note } = await request.json().catch(() => ({}));
  const updates: Record<string, any> = handled
    ? { handled_at: new Date().toISOString(), handled_by: profile.id }
    : { handled_at: null, handled_by: null };
  if (typeof note === "string") updates.admin_note = note.trim().slice(0, 500) || null;

  const admin = createAdminSupabase();
  const { error } = await admin.from("staff_alerts").update(updates).eq("id", params.id);
  if (error) return NextResponse.json({ error: "העדכון נכשל" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
