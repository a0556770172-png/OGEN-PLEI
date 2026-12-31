import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/business/requireAdmin";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { notifyUsers } from "@/lib/notifications";
import { PAYMENTS } from "@/lib/constants";

// החלטת המנהל על אפליקציה שלא נקנתה חודש: להקפיא, או להשאיר/להחזיר למכירה לחודש נוסף.
export async function POST(request: Request) {
  const a = await requireAdmin();
  if ("res" in a) return a.res;
  const { appId, action } = await request.json().catch(() => ({}));
  if (typeof appId !== "string" || !appId || (action !== "freeze" && action !== "keep")) {
    return NextResponse.json({ error: "בקשה לא תקינה" }, { status: 400 });
  }
  const admin = createAdminSupabase();
  const { data: app } = await admin.from("apps").select("id, name, developer_id, price_cents, sales_frozen_at").eq("id", appId).maybeSingle();
  if (!app || app.price_cents == null) return NextResponse.json({ error: "האפליקציה לא נמצאה" }, { status: 404 });

  const now = new Date().toISOString();
  const { error } = await admin
    .from("apps")
    .update(action === "freeze" ? { sales_frozen_at: now } : { sales_frozen_at: null, sales_alerted_at: null, sales_alert_sms_at: null, sales_clock_at: now })
    .eq("id", appId);
  if (error) return NextResponse.json({ error: "השמירה נכשלה" }, { status: 500 });

  if (action === "freeze" && !app.sales_frozen_at) {
    notifyUsers([app.developer_id], {
      kind: "app_frozen",
      title: `המכירה של "${app.name}" הוקפאה`,
      body: `האפליקציה לא נקנתה ${PAYMENTS.unsoldAlertDays} יום, והיא מוקפאת עד לבירור. לחצו כדי לפנות לצוות.`,
      url: "/support?business=1"
    }).catch(() => {});
  } else if (action === "keep" && app.sales_frozen_at) {
    notifyUsers([app.developer_id], { kind: "app_frozen", title: `"${app.name}" חזרה למכירה`, body: "צוות האתר ביטל את ההקפאה.", url: "/business" }).catch(() => {});
  }
  revalidatePath(`/apps/${appId}`);
  return NextResponse.json({ ok: true });
}
