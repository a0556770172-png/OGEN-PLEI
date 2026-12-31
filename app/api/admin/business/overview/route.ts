import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/business/requireAdmin";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/fetchAll";

export const dynamic = "force-dynamic";

// כל מה שהמנהל צריך למסלול העסקי: כמה מגיע לכל מפתח, הזמנות, תשלומים תקועים והחלטות AI.
const ORDER_COLUMNS =
  "id, status, pay_code, gross_cents, paid_cents, fee_cents, site_share_cents, developer_pool_cents, created_at, paid_at, app:apps(name), buyer:profiles!orders_buyer_id_fkey(username)";

export async function GET(request: Request) {
  const a = await requireAdmin();
  if ("res" in a) return a.res;
  const admin = createAdminSupabase();
  // חיפוש לפי קוד תשלום. בלי חיפוש: כל מה ששולם, ועוד הזמנות פתוחות שהקוד שלהן עוד תקף.
  const q = (new URL(request.url).searchParams.get("q") ?? "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 20);
  const orderList = () => admin.from("orders").select(ORDER_COLUMNS).order("created_at", { ascending: false });
  const nowIso = new Date().toISOString();

  const [ledger, paidOrders, { data: accounts }, { data: agreements }, { data: settled }, { data: open }, { data: stuck }, { data: ai }, { data: unsold }] = await Promise.all([
    fetchAll<{ profile_id: string; kind: string; amount_cents: number }>((f, t) => admin.from("earnings_ledger").select("profile_id, kind, amount_cents").order("id").range(f, t)),
    fetchAll<{ developer_id: string; gross_cents: number; fee_cents: number | null; site_share_cents: number | null }>((f, t) =>
      admin.from("orders").select("developer_id, gross_cents, fee_cents, site_share_cents").eq("status", "paid").order("id").range(f, t)
    ),
    admin.from("business_accounts").select("profile_id, paypal_email, payout_method").limit(1000),
    admin.from("business_agreements").select("id, profile_id, username, full_name, phone, version, signed_at").order("signed_at", { ascending: false }).limit(1000),
    q ? orderList().ilike("pay_code", `%${q}%`).limit(50) : orderList().in("status", ["paid", "underpaid", "refunded"]).limit(500),
    q ? Promise.resolve({ data: [] as any[] }) : orderList().eq("status", "pending").gt("expires_at", nowIso).limit(100),
    admin
      .from("kofi_donations")
      .select("kofi_transaction_id, claim_code, amount, currency, from_name, status, received_at")
      .in("status", ["received", "no_code", "invalid_or_used_code", "too_small_or_wrong_currency", "app_underpaid", "app_already", "app_unknown_code", "app_missing", "app_expired", "app_wrong_currency"])
      .order("received_at", { ascending: false })
      .limit(50),
    admin.from("app_ai_reviews").select("id, decision, reason, created_at, app:apps(id, name)").order("created_at", { ascending: false }).limit(50),
    admin.from("apps").select("id, name, sales_frozen_at, sales_alerted_at, last_sale_at, developer:profiles!apps_developer_id_fkey(username)").or("sales_frozen_at.not.is.null,sales_alerted_at.not.is.null").eq("status", "approved").order("sales_alerted_at", { ascending: false }).limit(200)
  ]);
  if (ledger.error || paidOrders.error) return NextResponse.json({ error: "שגיאה בטעינה" }, { status: 500 });

  type Row = { profileId: string; username: string; phone: string | null; paypalEmail: string | null; method: string; sales: number; gross: number; fees: number; site: number; paidOut: number; balance: number };
  const rows = new Map<string, Row>();
  const row = (id: string) => {
    let r = rows.get(id);
    if (!r) rows.set(id, (r = { profileId: id, username: "—", phone: null, paypalEmail: null, method: "paypal", sales: 0, gross: 0, fees: 0, site: 0, paidOut: 0, balance: 0 }));
    return r;
  };
  for (const acc of accounts ?? []) Object.assign(row(acc.profile_id), { paypalEmail: acc.paypal_email, method: acc.payout_method });
  // ההסכמים ממוינים מהחדש לישן - לוקחים את הטלפון מההסכם האחרון.
  for (const g of agreements ?? []) if (g.profile_id) row(g.profile_id).phone ??= g.phone;
  for (const o of paidOrders.data) {
    const r = row(o.developer_id);
    r.sales++;
    r.gross += o.gross_cents;
    r.fees += o.fee_cents ?? 0;
    r.site += o.site_share_cents ?? 0;
  }
  for (const l of ledger.data) {
    const r = row(l.profile_id);
    r.balance += l.amount_cents;
    if (l.kind === "payout") r.paidOut -= l.amount_cents;
  }
  const ids = [...rows.keys()];
  for (let i = 0; i < ids.length; i += 100) {
    const { data: names } = await admin.from("profiles").select("id, username").in("id", ids.slice(i, i + 100));
    for (const p of names ?? []) row(p.id).username = p.username;
  }

  return NextResponse.json({
    developers: [...rows.values()].sort((x, y) => y.balance - x.balance),
    orders: [...(open ?? []), ...(settled ?? [])].map((o: any) => ({
      id: o.id, status: o.status, code: o.pay_code, app: o.app?.name ?? "—", buyer: o.buyer?.username ?? "—",
      price: o.gross_cents, paid: o.paid_cents, fee: o.fee_cents, site: o.site_share_cents, developer: o.developer_pool_cents, at: o.paid_at ?? o.created_at
    })),
    stuck: (stuck ?? []).map((d) => ({ id: d.kofi_transaction_id, code: d.claim_code, amount: d.amount, currency: d.currency, from: d.from_name, status: d.status, at: d.received_at })),
    ai: (ai ?? []).map((r: any) => ({ id: r.id, app: r.app?.name ?? "—", appId: r.app?.id ?? null, decision: r.decision, reason: r.reason, at: r.created_at })),
    unsold: (unsold ?? []).map((f: any) => ({ id: f.id, app: f.name, developer: f.developer?.username ?? "—", lastSale: f.last_sale_at, frozen: !!f.sales_frozen_at })),
    agreements: (agreements ?? []).map((g) => ({ id: g.id, username: g.username, fullName: g.full_name, phone: g.phone, version: g.version, at: g.signed_at }))
  });
}
