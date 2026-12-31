import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/business/requireAdmin";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { recordPaidOrder } from "@/lib/payments/orders";

// אישור ידני של הזמנה - כשהקונה שילם בלי להדביק את הקוד, או שילם בחסר והשלים.
// הסכום הוא מה שהמנהל רואה בפועל ב-PayPal.
export async function POST(request: Request) {
  const a = await requireAdmin();
  if ("res" in a) return a.res;

  const { orderId, paidCents } = await request.json().catch(() => ({}));
  if (typeof orderId !== "string" || !Number.isInteger(paidCents) || paidCents <= 0) {
    return NextResponse.json({ error: "חסרים פרטים" }, { status: 400 });
  }
  const { data: order } = await createAdminSupabase().from("orders").select("gross_cents").eq("id", orderId).maybeSingle();
  if (!order) return NextResponse.json({ error: "ההזמנה לא נמצאה" }, { status: 404 });
  if (paidCents < order.gross_cents) return NextResponse.json({ error: "הסכום נמוך ממחיר ההזמנה" }, { status: 400 });

  const outcome = await recordPaidOrder(orderId, paidCents, `manual-${orderId}`, { manual: true });
  if (outcome !== "paid") return NextResponse.json({ error: "ההזמנה כבר טופלה" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
