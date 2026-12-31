import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { cleanEmail } from "@/lib/business/validate";

// לאן להעביר את הרווחים. לא נשמרים כאן פרטי בנק - מי שבוחר בנק, המנהל יוצר איתו קשר.
export async function POST(request: Request) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user, profile } = result;
  if (profile.banned) return NextResponse.json({ error: "החשבון שלך חסום" }, { status: 403 });
  if (!profile.is_business) return NextResponse.json({ error: "אין חשבון עסקי" }, { status: 403 });

  const body = await request.json().catch(() => ({}));
  const email = cleanEmail(body.paypalEmail);
  if (!email) return NextResponse.json({ error: "כתובת PayPal לא תקינה" }, { status: 400 });
  const method = body.payoutMethod === "bank" ? "bank" : "paypal";

  const { error } = await createAdminSupabase()
    .from("business_accounts")
    .upsert({ profile_id: user.id, paypal_email: email, payout_method: method, updated_at: new Date().toISOString() });
  if (error) return NextResponse.json({ error: "השמירה נכשלה" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
