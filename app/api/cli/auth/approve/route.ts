import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { normalizeUserCode, rateLimited } from "@/lib/apiTokens";

const NOT_FOUND = "הקוד לא נמצא או שפג תוקפו. הריצו שוב את פקודת ההתחברות וקבלו קוד חדש.";

// שלב 2: המשתמש המחובר באתר מקליד את הקוד שהכלי הציג, רואה איזה מחשב מבקש, ומאשר או דוחה.
// בכוונה רק בהתחברות רגילה בדפדפן (לא עם אסימון) - מחשב מחובר לא יכול לאשר מחשבים נוספים.
export async function POST(request: Request) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user } = result;

  if (rateLimited(`cli-approve:${user.id}`, 20, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "יותר מדי ניסיונות. נסו שוב בעוד כמה דקות." }, { status: 429 });
  }

  const { code, action } = await request.json().catch(() => ({}));
  const userCode = normalizeUserCode(code);
  if (!userCode || !["lookup", "approve", "deny"].includes(action)) {
    return NextResponse.json({ error: "יש להקליד קוד בן 8 תווים" }, { status: 400 });
  }

  const admin = createAdminSupabase();
  const { data: row } = await admin
    .from("cli_auth_requests")
    .select("id, device_name, created_at")
    .eq("user_code", userCode)
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (!row) return NextResponse.json({ error: NOT_FOUND }, { status: 404 });

  if (action === "lookup") return NextResponse.json({ deviceName: row.device_name, createdAt: row.created_at });

  const { data: updated, error } = await admin
    .from("cli_auth_requests")
    .update({ status: action === "approve" ? "approved" : "denied", user_id: user.id })
    .eq("id", row.id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (error) return NextResponse.json({ error: `שגיאה: ${error.message}` }, { status: 500 });
  if (!updated) return NextResponse.json({ error: NOT_FOUND }, { status: 404 });

  return NextResponse.json({ ok: true });
}
