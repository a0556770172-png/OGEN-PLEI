import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/business/requireAdmin";
import { recordRefund } from "@/lib/payments/orders";

// רישום החזר כספי שבוצע ב-PayPal. מבטל את הרווחים של ההזמנה. לא מבצע החזר בעצמו.
export async function POST(request: Request) {
  const a = await requireAdmin();
  if ("res" in a) return a.res;

  const { orderId } = await request.json().catch(() => ({}));
  if (typeof orderId !== "string") return NextResponse.json({ error: "חסר מזהה הזמנה" }, { status: 400 });

  const outcome = await recordRefund(orderId);
  if (outcome === "missing") return NextResponse.json({ error: "ההזמנה לא נמצאה" }, { status: 404 });
  if (outcome === "already") return NextResponse.json({ error: "ההזמנה אינה במצב ששולמה" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
