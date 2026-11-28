import { NextResponse } from "next/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { hashSecret, newToken, MAX_TOKENS_PER_USER, TOKEN_TTL_DAYS } from "@/lib/apiTokens";

// שלב 3: הכלי שואל אם הבקשה אושרה. אחרי אישור הוא מקבל את האסימון - פעם אחת בלבד.
export async function POST(request: Request) {
  const { deviceCode } = await request.json().catch(() => ({}));
  if (typeof deviceCode !== "string" || !deviceCode || deviceCode.length > 100) {
    return NextResponse.json({ error: "בקשה לא תקינה" }, { status: 400 });
  }

  const admin = createAdminSupabase();
  const deviceHash = hashSecret(deviceCode);
  const { data: row, error: readError } = await admin
    .from("cli_auth_requests")
    .select("id, status, expires_at")
    .eq("device_hash", deviceHash)
    .maybeSingle();
  if (readError) return NextResponse.json({ error: `שגיאה: ${readError.message}` }, { status: 500 });

  if (!row || new Date(row.expires_at).getTime() <= Date.now()) return NextResponse.json({ status: "expired" });
  if (row.status === "pending") return NextResponse.json({ status: "pending" });

  // מוחקים ומחזירים באותה פעולה - שתי בדיקות במקביל לא יקבלו שני אסימונים.
  const { data: claimed } = await admin
    .from("cli_auth_requests")
    .delete()
    .eq("id", row.id)
    .select("status, user_id, device_name")
    .maybeSingle();
  if (!claimed) return NextResponse.json({ status: "expired" });
  if (claimed.status !== "approved" || !claimed.user_id) return NextResponse.json({ status: "denied" });

  const token = newToken();
  const expiresAt = new Date(Date.now() + TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await admin.from("api_tokens").insert({
    user_id: claimed.user_id,
    name: claimed.device_name,
    token_hash: hashSecret(token),
    expires_at: expiresAt
  });
  if (error) return NextResponse.json({ error: `שגיאה ביצירת החיבור: ${error.message}` }, { status: 500 });

  // שומרים רק את החיבורים החדשים ביותר של המשתמש.
  const { data: old } = await admin
    .from("api_tokens")
    .select("id")
    .eq("user_id", claimed.user_id)
    .order("created_at", { ascending: false })
    .range(MAX_TOKENS_PER_USER, MAX_TOKENS_PER_USER + 50);
  if (old?.length) await admin.from("api_tokens").delete().in("id", old.map((t) => t.id));

  return NextResponse.json({ status: "approved", token, expiresAt });
}
