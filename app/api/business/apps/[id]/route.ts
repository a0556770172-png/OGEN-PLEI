import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { isAppHolder } from "@/lib/partners";
import { businessTrackReleased, isBusinessTrackVisible } from "@/lib/businessTrack";
import { cleanKeys, cleanPriceCents, cleanText, PRICE_ERROR } from "@/lib/business/validate";
import { assignKey } from "@/lib/payments/orders";
import { isActiveBusiness } from "@/lib/business/account";

// ניהול אפליקציה בתשלום ע"י המפתח: מחיר, מפתחות, פרטי קשר והוראות.
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user, profile } = result;
  if (profile.banned) return NextResponse.json({ error: "החשבון שלך חסום" }, { status: 403 });
  if (!isBusinessTrackVisible(profile, await businessTrackReleased()) || !profile.is_business) {
    return NextResponse.json({ error: "אין חשבון עסקי" }, { status: 403 });
  }

  const admin = createAdminSupabase();
  const { data: app } = await admin.from("apps").select("id, name, developer_id, partner_id, price_cents, delivery_type").eq("id", params.id).single();
  if (!app || app.price_cents == null || !isAppHolder(app, user.id)) return NextResponse.json({ error: "האפליקציה לא נמצאה" }, { status: 404 });

  const body = await request.json().catch(() => ({}));

  if (body.priceCents !== undefined) {
    const price = cleanPriceCents(body.priceCents);
    if (price === null) return NextResponse.json({ error: PRICE_ERROR }, { status: 400 });
    // בלי PRO MAX או הסכם מעודכן אפשר לטפל בקונים קיימים, אבל לא לשנות מחירים.
    if (!(await isActiveBusiness(profile))) return NextResponse.json({ error: "כדי לשנות מחיר צריך PRO MAX והסכם חתום" }, { status: 403 });
    await admin.from("apps").update({ price_cents: price }).eq("id", app.id);
  }

  if (body.contact !== undefined || body.instructions !== undefined) {
    const contact = cleanText(body.contact, 500);
    if (app.delivery_type === "contact" && !contact) return NextResponse.json({ error: "חובה למלא דרך ליצירת קשר" }, { status: 400 });
    await admin.from("app_secrets").upsert({ app_id: app.id, contact, instructions: cleanText(body.instructions, 2000), updated_at: new Date().toISOString() });
  }

  let added = 0;
  if (body.keys !== undefined) {
    const keys = cleanKeys(body.keys);
    if (!keys.length) return NextResponse.json({ error: "לא נמצאו מפתחות תקינים (שורה לכל מפתח)" }, { status: 400 });
    const { data, error } = await admin
      .from("license_keys")
      .upsert(keys.map((k) => ({ app_id: app.id, key_value: k })), { onConflict: "app_id,key_value", ignoreDuplicates: true })
      .select("id");
    if (error) return NextResponse.json({ error: "שמירת המפתחות נכשלה" }, { status: 500 });
    added = data?.length ?? 0;

    // קונים ששילמו כשלא היו מפתחות - מקבלים עכשיו.
    const { data: paid } = await admin.from("orders").select("id, license_keys(id)").eq("app_id", app.id).eq("status", "paid").limit(1000);
    for (const o of (paid ?? []) as any[]) {
      const has = Array.isArray(o.license_keys) ? o.license_keys.length > 0 : !!o.license_keys;
      if (!has) await assignKey(o.id, app, false);
    }
  }

  if (body.deleteUnusedKeys === true) {
    await admin.from("license_keys").delete().eq("app_id", app.id).is("assigned_at", null);
  }

  revalidatePath(`/apps/${app.id}`);
  return NextResponse.json({ ok: true, added });
}
