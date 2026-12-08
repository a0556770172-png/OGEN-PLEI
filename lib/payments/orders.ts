import { createAdminSupabase } from "@/lib/supabase/admin";
import { notifyUsers } from "@/lib/notifications";
import { PAYMENTS } from "@/lib/constants";
import { isAppHolder } from "@/lib/partners";
import { splitSale } from "./split";

// האם אפליקציה נמצאת כרגע על המדף הפרימיום: בתשלום, מאושרת, ונמכרה (או אושרה) לפני פחות מ-30 יום.
// אפליקציה שלא נמכרה 30 יום יורדת מהמדף בלבד - היא לא נמחקת ולא משתנה.
export function onPremiumShelf(
  app: { price_agorot?: number | null; status: string; last_sale_at?: string | null; reviewed_at?: string | null; created_at: string },
  now = Date.now()
): boolean {
  if (app.price_agorot == null || app.status !== "approved") return false;
  const since = now - PAYMENTS.premiumDaysWithoutSale * 24 * 60 * 60 * 1000;
  const anchor = app.last_sale_at ?? app.reviewed_at ?? app.created_at;
  return new Date(anchor).getTime() >= since;
}

// האם למשתמש יש גישה להורדה של אפליקציה בתשלום: בעלים/שותף, או הזמנה ששולמה.
export async function hasPaidAccess(appId: string, userId: string, app: { developer_id: string; partner_id?: string | null }): Promise<boolean> {
  if (isAppHolder(app, userId)) return true;
  const admin = createAdminSupabase();
  const { data } = await admin
    .from("orders")
    .select("id")
    .eq("buyer_id", userId)
    .eq("app_id", appId)
    .eq("status", "paid")
    .limit(1);
  return !!data?.length;
}

// קריאה מה-webhook של חברת הסליקה אחרי תשלום מאושר. idempotent: אותו אירוע שמגיע פעמיים לא יירשם פעמיים.
export async function recordPaidOrder(
  orderId: string,
  providerFeeAgorot: number,
  paidAmountAgorot: number,
  providerRef: string
): Promise<"paid" | "already" | "missing" | "amount_mismatch"> {
  const admin = createAdminSupabase();
  const { data: order } = await admin.from("orders").select("*").eq("id", orderId).maybeSingle();
  if (!order) return "missing";
  if (order.status !== "pending") return "already";
  // הסכום שהספק דיווח חייב להתאים למחיר ההזמנה - אחרת לא מאשרים.
  if (paidAmountAgorot !== order.gross_agorot) return "amount_mismatch";

  const { data: app } = await admin.from("apps").select("id, name, developer_id, partner_id").eq("id", order.app_id).single();
  if (!app) return "missing";

  const split = splitSale(order.gross_agorot, providerFeeAgorot, !!app.partner_id);
  const paidAt = new Date().toISOString();

  // העדכון מותנה ב-status='pending' - רק הקריאה הראשונה שמצליחה ממשיכה לרישום הרווחים.
  const { data: claimed } = await admin
    .from("orders")
    .update({
      status: "paid",
      paid_at: paidAt,
      provider_ref: providerRef,
      provider_fee_agorot: providerFeeAgorot,
      site_share_agorot: split.siteShareAgorot,
      developer_pool_agorot: split.developerPoolAgorot
    })
    .eq("id", orderId)
    .eq("status", "pending")
    .select("id");
  if (!claimed?.length) return "already";

  const rows = split.payouts.map((p) => ({
    profile_id: p.kind === "partner" ? app.partner_id! : app.developer_id,
    order_id: orderId,
    kind: "sale",
    amount_agorot: p.amountAgorot
  }));
  await admin.from("earnings_ledger").insert(rows);
  await admin.from("apps").update({ last_sale_at: paidAt }).eq("id", app.id);

  notifyUsers([app.developer_id, ...(app.partner_id ? [app.partner_id] : [])], {
    kind: "app_sale",
    title: `נמכרה האפליקציה "${app.name}"`,
    body: "הרווח נוסף לחשבון העסקי שלכם. הפירוט זמין בדף הרווחים.",
    url: "/dashboard/developer"
  }).catch(() => {});

  return "paid";
}

// החזר כספי: הופך את הרווחים של ההזמנה (רישום שלילי) ומסמן אותה כמוחזרת.
export async function recordRefund(orderId: string): Promise<"refunded" | "already" | "missing"> {
  const admin = createAdminSupabase();
  const { data: order } = await admin.from("orders").select("id, status").eq("id", orderId).maybeSingle();
  if (!order) return "missing";
  if (order.status !== "paid") return "already";

  const { data: claimed } = await admin
    .from("orders")
    .update({ status: "refunded" })
    .eq("id", orderId)
    .eq("status", "paid")
    .select("id");
  if (!claimed?.length) return "already";

  const { data: sales } = await admin.from("earnings_ledger").select("profile_id, amount_agorot").eq("order_id", orderId).eq("kind", "sale");
  if (sales?.length) {
    await admin.from("earnings_ledger").insert(
      sales.map((s) => ({ profile_id: s.profile_id, order_id: orderId, kind: "refund", amount_agorot: -s.amount_agorot }))
    );
  }
  return "refunded";
}
