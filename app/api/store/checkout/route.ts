import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { isAppHolder } from "@/lib/partners";
import { getPaymentProvider } from "@/lib/payments/provider";
import { hasPaidAccess, onPremiumShelf } from "@/lib/payments/orders";
import { businessTrackReleased, isBusinessTrackVisible } from "@/lib/businessTrack";

// התחלת רכישה: יוצרים הזמנה ממתינה ומחזירים דף תשלום מאובטח של חברת הסליקה.
// הכרטיס מוזן בדף של הספר בלבד - לא עובר דרך השרת שלנו.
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

  // Grow דורש שם מלא (לפחות שתי מילים) וטלפון נייד ישראלי. הפרטים נשלחים לספק בלבד.
  const fullName = typeof body.fullName === "string" ? body.fullName.trim().replace(/\s+/g, " ") : "";
  const phone = typeof body.phone === "string" ? body.phone.replace(/[\s-]/g, "") : "";
  if (!/^\p{L}+(?: \p{L}+)+$/u.test(fullName)) {
    return NextResponse.json({ error: "יש להזין שם מלא (לפחות שתי מילים)" }, { status: 400 });
  }
  if (!/^05\d{8}$/.test(phone)) {
    return NextResponse.json({ error: "יש להזין מספר נייד ישראלי תקין (05X-XXXXXXX)" }, { status: 400 });
  }

  const admin = createAdminSupabase();
  const { data: app } = await admin.from("apps").select("*").eq("id", appId).single();
  if (!app || app.price_agorot == null) return NextResponse.json({ error: "האפליקציה לא נמצאה" }, { status: 404 });
  if (isAppHolder(app, user.id)) return NextResponse.json({ error: "זו האפליקציה שלכם" }, { status: 400 });
  if (!onPremiumShelf(app)) return NextResponse.json({ error: "האפליקציה אינה זמינה לרכישה כרגע" }, { status: 403 });
  if (await hasPaidAccess(app.id, user.id, app)) {
    return NextResponse.json({ error: "כבר רכשתם את האפליקציה הזו" }, { status: 409 });
  }

  const provider = getPaymentProvider();
  if (!provider) {
    // עדיין אין חשבון סליקה מחובר - לא מבצעים שום חיוב ולא מציגים כאילו הצליח.
    return NextResponse.json({ error: "מערכת התשלומים עדיין לא פעילה. לא בוצע חיוב." }, { status: 503 });
  }

  const { data: order, error } = await admin
    .from("orders")
    .insert({
      buyer_id: user.id,
      app_id: app.id,
      developer_id: app.developer_id,
      gross_agorot: app.price_agorot,
      provider: provider.name,
      status: "pending"
    })
    .select("id")
    .single();
  if (error || !order) return NextResponse.json({ error: "שגיאה ביצירת ההזמנה" }, { status: 500 });

  const origin = new URL(request.url).origin;
  let checkout;
  try {
    checkout = await provider.createCheckout({
      orderId: order.id,
      amountAgorot: app.price_agorot,
      description: app.name,
      buyerFullName: fullName,
      buyerPhone: phone,
      returnUrl: `${origin}/apps/${app.id}`
    });
  } catch {
    await admin.from("orders").update({ status: "failed" }).eq("id", order.id);
    return NextResponse.json({ error: "יצירת דף התשלום נכשלה. לא בוצע חיוב, נסו שוב מאוחר יותר." }, { status: 502 });
  }
  await admin.from("orders").update({ provider_ref: checkout.providerRef }).eq("id", order.id);

  return NextResponse.json({ url: checkout.url });
}
