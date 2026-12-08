import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { recordRefund } from "@/lib/payments/orders";

// רישום החזר כספי שבוצע בפורטל של הספר. הופך את הרווחים של ההזמנה. לא מבצע החזר בעצמו.
export async function POST(request: Request) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  if (result.profile.role !== "admin") return NextResponse.json({ error: "רק מנהל" }, { status: 403 });

  const { orderId } = await request.json().catch(() => ({}));
  if (typeof orderId !== "string") return NextResponse.json({ error: "חסר מזהה הזמנה" }, { status: 400 });

  const outcome = await recordRefund(orderId);
  if (outcome === "missing") return NextResponse.json({ error: "ההזמנה לא נמצאה" }, { status: 404 });
  if (outcome === "already") return NextResponse.json({ error: "ההזמנה אינה במצב ששולמה" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
