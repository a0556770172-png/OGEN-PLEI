import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";

// יתרת רווחים ופירוט אחרון של המשתמש (מפתח/שותף). המשתמש רואה רק את החשבון שלו.
export async function GET() {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user } = result;

  const admin = createAdminSupabase();
  const { data: rows, error } = await admin
    .from("earnings_ledger")
    .select("kind, amount_agorot, order_id, created_at")
    .eq("profile_id", user.id)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return NextResponse.json({ error: "שגיאה בטעינת הרווחים" }, { status: 500 });

  const balanceAgorot = (rows ?? []).reduce((sum, r) => sum + r.amount_agorot, 0);
  return NextResponse.json({ balanceAgorot, recent: (rows ?? []).slice(0, 50) });
}
