import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { isAppHolder } from "@/lib/partners";
import { getOrCreateOrder, hasBought } from "@/lib/payments/orders";
import { businessTrackReleased, isBusinessTrackVisible } from "@/lib/businessTrack";
import { KOFI, PAYMENTS } from "@/lib/constants";

// התחלת רכישה: יוצרים הזמנה עם קוד חד-פעמי. התשלום עצמו ב-Ko-fi (PayPal / כרטיס),
// והקוד בהודעה מקשר את התשלום להזמנה.
export async function POST(request: Request) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user, profile } = result;
  if (profile.banned) return NextResponse.json({ error: "החשבון שלך חסום" }, { status: 403 });

  if (!isBusinessTrackVisible(profile, await businessTrackReleased())) {
    return NextResponse.json({ error: "המסלול העסקי עדיין לא זמין" }, { status: 404 });
  }

  const body = await request.json().catch(() => ({}));
  const appId = typeof body.appId === "string" ? body.appId : "";
  if (!appId) return NextResponse.json({ error: "חסר מזהה אפליקציה" }, { status: 400 });

  const admin = createAdminSupabase();
  const { data: app } = await admin.from("apps").select("id, developer_id, partner_id, status, price_cents, delivery_type, download_paused, download_paused_until, sales_frozen_at").eq("id", appId).single();
  if (!app || app.price_cents == null) return NextResponse.json({ error: "האפליקציה לא נמצאה" }, { status: 404 });
  if (app.status !== "approved") return NextResponse.json({ error: "האפליקציה אינה זמינה לרכישה" }, { status: 403 });
  if (app.sales_frozen_at) return NextResponse.json({ error: "המכירה של האפליקציה מוקפאת כרגע" }, { status: 409 });
  // המנהל יכול לקנות גם אפליקציה של עצמו - כדי לבדוק את תהליך הרכישה.
  if (isAppHolder(app, user.id) && profile.role !== "admin") return NextResponse.json({ error: "זו האפליקציה שלכם" }, { status: 400 });
  if (app.download_paused || (app.download_paused_until && new Date(app.download_paused_until).getTime() > Date.now())) {
    return NextResponse.json({ error: "המפתח השהה זמנית את האפליקציה. נסו שוב מאוחר יותר." }, { status: 409 });
  }
  if (await hasBought(app.id, user.id)) {
    return NextResponse.json({ error: "כבר רכשתם את האפליקציה הזו" }, { status: 409 });
  }
  if (app.delivery_type === "key") {
    const { count } = await admin.from("license_keys").select("id", { count: "exact", head: true }).eq("app_id", app.id).is("assigned_at", null);
    if (!count) return NextResponse.json({ error: "כרגע אזלו מפתחות ההפעלה. נסו שוב מאוחר יותר." }, { status: 409 });
  }

  const order = await getOrCreateOrder(user.id, { id: app.id, developer_id: app.developer_id, price_cents: app.price_cents });
  return NextResponse.json({
    orderId: order.id,
    code: order.pay_code,
    // אם כבר שולם חלק - רק מה שחסר
    priceCents: order.gross_cents - (order.paid_cents ?? 0),
    payUrl: KOFI.url,
    validDays: PAYMENTS.orderCodeDays
  });
}
