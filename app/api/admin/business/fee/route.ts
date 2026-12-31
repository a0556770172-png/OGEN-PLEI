import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/business/requireAdmin";
import { createAdminSupabase } from "@/lib/supabase/admin";

// תיקון העמלה של הזמנה לפי מה שבאמת ירד ב-PayPal. ההפרש נזקף למפתח.
export async function POST(request: Request) {
  const a = await requireAdmin();
  if ("res" in a) return a.res;

  const { orderId, feeCents } = await request.json().catch(() => ({}));
  if (typeof orderId !== "string" || !Number.isInteger(feeCents) || feeCents < 0) {
    return NextResponse.json({ error: "חסרים פרטים" }, { status: 400 });
  }
  const { data, error } = await createAdminSupabase().rpc("adjust_order_fee", { p_order: orderId, p_fee: feeCents });
  if (error) return NextResponse.json({ error: "העדכון נכשל" }, { status: 500 });
  if (data !== "ok") return NextResponse.json({ error: data === "bad_fee" ? "עמלה לא סבירה" : "ההזמנה אינה במצב ששולמה" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
