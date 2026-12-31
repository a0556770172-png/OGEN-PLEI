import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/business/requireAdmin";
import { createAdminSupabase } from "@/lib/supabase/admin";

// רושם שהיתרה של מפתח הועברה אליו (ב-PayPal או בבנק, מחוץ למערכת).
export async function POST(request: Request) {
  const a = await requireAdmin();
  if ("res" in a) return a.res;

  const { profileId, amountCents } = await request.json().catch(() => ({}));
  if (typeof profileId !== "string" || !Number.isInteger(amountCents)) return NextResponse.json({ error: "חסרים פרטים" }, { status: 400 });

  const { data, error } = await createAdminSupabase().rpc("record_payout", { p_profile: profileId, p_expected: amountCents });
  if (error) return NextResponse.json({ error: "שגיאה ברישום ההעברה" }, { status: 500 });
  if (data === "empty") return NextResponse.json({ error: "אין יתרה לתשלום" }, { status: 400 });
  if (data === "changed") return NextResponse.json({ error: "היתרה השתנתה בינתיים - רעננו את הדף ובדקו את הסכום" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
