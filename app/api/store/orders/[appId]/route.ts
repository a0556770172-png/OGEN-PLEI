import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { isAppHolder } from "@/lib/partners";
import { assignKey } from "@/lib/payments/orders";

export const dynamic = "force-dynamic";

// מצב הרכישה של המשתמש המחובר לאפליקציה, ואם שולמה - מה שמגיע לו (מפתח / פרטי קשר).
export async function GET(_request: Request, { params }: { params: { appId: string } }) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user, profile } = result;
  if (profile.banned) return NextResponse.json({ error: "החשבון שלך חסום" }, { status: 403 });

  const admin = createAdminSupabase();
  const { data: orders } = await admin
    .from("orders")
    .select("id, status")
    .eq("buyer_id", user.id)
    .eq("app_id", params.appId)
    .order("created_at", { ascending: false })
    .limit(20);
  const paid = orders?.find((o) => o.status === "paid");
  if (!paid) {
    const { data: own } = await admin.from("apps").select("developer_id, partner_id").eq("id", params.appId).maybeSingle();
    return NextResponse.json({ status: orders?.[0]?.status ?? "none", isOwner: !!own && isAppHolder(own, user.id) });
  }

  const [{ data: app }, { data: secrets }] = await Promise.all([
    admin.from("apps").select("id, name, developer_id, delivery_type").eq("id", params.appId).single(),
    admin.from("app_secrets").select("contact, instructions").eq("app_id", params.appId).maybeSingle()
  ]);
  if (!app) return NextResponse.json({ status: "paid" });

  let licenseKey: string | null = null;
  if (app.delivery_type === "key") {
    const { data: row } = await admin.from("license_keys").select("key_value").eq("order_id", paid.id).maybeSingle();
    licenseKey = row?.key_value ?? (await assignKey(paid.id, app, false).catch(() => null));
  }
  return NextResponse.json({
    status: "paid",
    deliveryType: app.delivery_type,
    licenseKey,
    contact: app.delivery_type === "contact" ? secrets?.contact ?? null : null,
    instructions: secrets?.instructions ?? null
  });
}
