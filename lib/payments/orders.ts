import { createAdminSupabase } from "@/lib/supabase/admin";
import { notifyUsers } from "@/lib/notifications";
import { notifyAdmins } from "@/lib/push";
import { PAYMENTS } from "@/lib/constants";
import { getBusinessSettings } from "@/lib/business/settings";
import { estimateFeeCents, splitSale, usd } from "./split";
import { randomChunk } from "./kofi";

const DAY = 24 * 60 * 60 * 1000;

// האם אפליקציה נמצאת כרגע על מדף הפרימיום: בתשלום, מאושרת, ונמכרה (או אושרה) לאחרונה.
// ירידה מהמדף לא מונעת רכישה מעמוד האפליקציה.
export function onPremiumShelf(
  app: { price_cents?: number | null; status: string; last_sale_at?: string | null; reviewed_at?: string | null; created_at: string },
  now = Date.now()
): boolean {
  if (app.price_cents == null || app.status !== "approved") return false;
  const anchor = app.last_sale_at ?? app.reviewed_at ?? app.created_at;
  return new Date(anchor).getTime() >= now - PAYMENTS.premiumDaysWithoutSale * DAY;
}

export async function hasBought(appId: string, userId: string): Promise<boolean> {
  const { data } = await createAdminSupabase()
    .from("orders")
    .select("id")
    .eq("buyer_id", userId)
    .eq("app_id", appId)
    .eq("status", "paid")
    .limit(1);
  return !!data?.length;
}

export function extractOrderCode(message: string | null | undefined): string | null {
  const m = (message || "").match(/APP-[A-Z2-9]{4}-[A-Z2-9]{4}/i);
  return m ? m[0].toUpperCase() : null;
}

// הזמנה פתוחה של אותו קונה לאותה אפליקציה - משתמשים בה שוב, כך שהקוד לא משתנה.
// הזמנה ששולמה חלקית תמיד ממשיכה (במחיר שלה), כדי שהכסף שכבר הגיע לא ילך לאיבוד.
export async function getOrCreateOrder(buyerId: string, app: { id: string; developer_id: string; price_cents: number }) {
  const admin = createAdminSupabase();
  const cols = "id, pay_code, gross_cents, paid_cents, status";
  const { data: open, error: openErr } = await admin
    .from("orders")
    .select(`${cols}, expires_at`)
    .eq("buyer_id", buyerId)
    .eq("app_id", app.id)
    .in("status", ["pending", "underpaid"])
    .not("pay_code", "is", null)
    .order("created_at", { ascending: false })
    .limit(50);
  if (openErr) throw openErr;
  const existing =
    open?.find((o) => o.status === "underpaid") ??
    open?.find((o) => o.gross_cents === app.price_cents && new Date(o.expires_at).getTime() > Date.now());
  if (existing) return existing;

  const { data, error } = await admin
    .from("orders")
    .insert({
      buyer_id: buyerId,
      app_id: app.id,
      developer_id: app.developer_id,
      gross_cents: app.price_cents,
      provider: "kofi",
      status: "pending",
      pay_code: `APP-${randomChunk(4)}-${randomChunk(4)}`,
      expires_at: new Date(Date.now() + PAYMENTS.orderCodeDays * DAY).toISOString()
    })
    .select(cols)
    .single();
  if (error || !data) throw error ?? new Error("order insert failed");
  return data;
}

export type PaidOutcome = "paid" | "already" | "missing" | "underpaid" | "expired";

// קריאה אחרי תשלום שהגיע (webhook או אישור ידני של המנהל). בטוח לקריאה חוזרת.
// paidCents = סך כל מה ששולם על ההזמנה עד עכשיו. שגיאת מסד נתונים נזרקת, ולא נחשבת "לא נמצא".
export async function recordPaidOrder(orderId: string, paidCents: number, providerRef: string, opts: { manual?: boolean } = {}): Promise<PaidOutcome> {
  const admin = createAdminSupabase();
  const { data: order, error: orderErr } = await admin.from("orders").select("id, status, app_id, gross_cents, buyer_id, expires_at").eq("id", orderId).maybeSingle();
  if (orderErr) throw orderErr;
  if (!order) return "missing";
  if (order.status !== "pending" && order.status !== "underpaid") return "already";

  const { data: app, error: appErr } = await admin.from("apps").select("id, name, status, price_cents, developer_id, partner_id, delivery_type").eq("id", order.app_id).maybeSingle();
  if (appErr) throw appErr;
  if (!app) return "missing";

  // קוד ישן לא שומר מחיר ישן: אחרי שפג התוקף (ועוד יום חסד) התשלום עובר לבדיקת המנהל.
  if (!opts.manual && order.status === "pending" && order.expires_at && new Date(order.expires_at).getTime() + DAY < Date.now() && paidCents < (app.price_cents ?? 0)) {
    return "expired";
  }

  const buyer = order.buyer_id ? [order.buyer_id as string] : [];
  if (paidCents < order.gross_cents) {
    const { error } = await admin.from("orders").update({ status: "underpaid", paid_cents: paidCents }).eq("id", orderId).in("status", ["pending", "underpaid"]);
    if (error) throw error;
    notifyUsers(buyer, {
      kind: "app_purchase",
      title: `התשלום על "${app.name}" נמוך מהמחיר`,
      body: `התקבלו ${usd(paidCents)} מתוך ${usd(order.gross_cents)}. לחצו שוב על הקנייה כדי להשלים את ההפרש עם אותו קוד.`,
      url: `/apps/${app.id}`
    }).catch(() => {});
    return "underpaid";
  }

  const settings = await getBusinessSettings();
  const split = splitSale(paidCents, estimateFeeCents(paidCents, settings.feePercent, settings.feeFixedCents), !!app.partner_id);

  const { data: outcome, error } = await admin.rpc("settle_order", {
    p_order: orderId,
    p_paid: paidCents,
    p_fee: split.feeCents,
    p_site: split.siteShareCents,
    p_developer: split.developerCents,
    p_partner: split.partnerCents,
    p_partner_id: app.partner_id ?? null,
    p_ref: providerRef
  });
  if (error) throw error;
  if (outcome !== "paid") return outcome as "already" | "missing";

  // מכאן התשלום סגור. תקלה במסירת מפתח לא מבטלת אותו - המפתח ישויך בכניסה הבאה לעמוד.
  let keyMissing = false;
  if (app.delivery_type === "key") keyMissing = !(await assignKey(orderId, app).catch(() => null));

  notifyUsers([app.developer_id, ...(app.partner_id ? [app.partner_id] : [])], {
    kind: "app_sale",
    title: `💰 נמכרה האפליקציה "${app.name}"`,
    body: `נזקפו לכם ${usd(split.developerCents)}. הפירוט בחשבון העסקי.`,
    url: "/business"
  }).catch(() => {});
  notifyUsers(buyer, {
    kind: "app_purchase",
    title: `הרכישה של "${app.name}" אושרה`,
    body: keyMissing ? "מפתח ההפעלה יישלח אליכם ברגע שהמפתח יוסיף מפתחות." : "כנסו לעמוד האפליקציה כדי לקבל את מה שרכשתם.",
    url: `/apps/${app.id}`
  }).catch(() => {});
  if (app.status !== "approved") {
    notifyAdmins({ title: "שולם על אפליקציה שהוסרה", body: `"${app.name}": כדאי לבדוק אם צריך החזר.`, url: "/dashboard/admin?tab=business" }).catch(() => {});
  }
  return "paid";
}

// משייך מפתח הפעלה להזמנה. notify=false בקריאות חוזרות (רענון עמוד), כדי לא להציף את המפתח בהתראות.
export async function assignKey(orderId: string, app: { id: string; name: string; developer_id: string }, notify = true): Promise<string | null> {
  const admin = createAdminSupabase();
  const { data: key, error } = await admin.rpc("assign_license_key", { p_order: orderId });
  if (error) throw error;
  if (notify) {
    const { count } = await admin.from("license_keys").select("id", { count: "exact", head: true }).eq("app_id", app.id).is("assigned_at", null);
    if (!key || count === 5 || count === 0) {
      notifyUsers([app.developer_id], {
        kind: "app_keys_low",
        title: count ? `נשארו רק ${count} מפתחות ל-"${app.name}"` : `נגמרו מפתחות ההפעלה של "${app.name}"`,
        body: "הוסיפו מפתחות בחשבון העסקי כדי שהמכירות לא ייעצרו.",
        url: "/business"
      }).catch(() => {});
    }
  }
  return (key as string | null) ?? null;
}

export async function recordRefund(orderId: string): Promise<"refunded" | "already" | "missing"> {
  const { data, error } = await createAdminSupabase().rpc("refund_order", { p_order: orderId });
  if (error) throw error;
  return data as "refunded" | "already" | "missing";
}

// לפני מחיקת אפליקציה או מפתח: אם יש קניות אמיתיות מחזיר true (אסור למחוק). אחרת מנקה הזמנות שלא שולמו.
export async function hasSalesElseClear(column: "app_id" | "developer_id", id: string): Promise<boolean> {
  const admin = createAdminSupabase();
  const { count, error } = await admin.from("orders").select("id", { count: "exact", head: true }).eq(column, id).in("status", ["paid", "underpaid", "refunded"]);
  if (error) throw error;
  if (count) return true;
  await admin.from("orders").delete().eq(column, id).in("status", ["pending", "failed"]);
  return false;
}
