import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/fetchAll";

export const dynamic = "force-dynamic";

// יתרת רווחים ופירוט אחרון. המשתמש רואה רק את החשבון שלו.
export async function GET() {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user } = result;

  const admin = createAdminSupabase();
  const { data: rows, error } = await fetchAll<{ kind: string; amount_cents: number; created_at: string }>((from, to) =>
    admin
      .from("earnings_ledger")
      .select("kind, amount_cents, created_at")
      .eq("profile_id", user.id)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to)
  );
  if (error) return NextResponse.json({ error: "שגיאה בטעינת הרווחים" }, { status: 500 });

  const balanceCents = (rows ?? []).reduce((sum, r) => sum + r.amount_cents, 0);
  return NextResponse.json({ balanceCents, recent: (rows ?? []).slice(0, 50) });
}
