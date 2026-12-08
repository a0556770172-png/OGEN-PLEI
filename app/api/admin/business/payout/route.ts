import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";

// מסמן שהיתרה של מפתח הועברה אליו (בהעברה בנקאית, מחוץ למערכת). רושם תנועת payout שמאפסת את היתרה.
export async function POST(request: Request) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  if (result.profile.role !== "admin") return NextResponse.json({ error: "רק מנהל" }, { status: 403 });

  const { profileId } = await request.json().catch(() => ({}));
  if (typeof profileId !== "string") return NextResponse.json({ error: "חסר מזהה משתמש" }, { status: 400 });

  const admin = createAdminSupabase();
  const { data: rows } = await admin.from("earnings_ledger").select("amount_agorot").eq("profile_id", profileId);
  const balance = (rows ?? []).reduce((s, r) => s + r.amount_agorot, 0);
  if (balance <= 0) return NextResponse.json({ error: "אין יתרה לתשלום" }, { status: 400 });

  const { error } = await admin.from("earnings_ledger").insert({ profile_id: profileId, kind: "payout", amount_agorot: -balance });
  if (error) return NextResponse.json({ error: "שגיאה ברישום ההעברה" }, { status: 500 });
  return NextResponse.json({ ok: true, paidAgorot: balance });
}
