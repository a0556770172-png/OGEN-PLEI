import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/profile";
import { createAdminSupabase } from "@/lib/supabase/admin";
import BusinessAdminPanel from "@/components/BusinessAdminPanel";

export const dynamic = "force-dynamic";
export const metadata = { title: "מסלול עסקי — ניהול" };

// ניהול המסלול העסקי: יתרות מפתחים להעברה, והזמנות להחזר. מנהל בלבד.
export default async function AdminBusinessPage() {
  const { profile } = await getCurrentProfile();
  if (!profile || profile.role !== "admin") notFound();

  const admin = createAdminSupabase();
  const [{ data: ledger }, { data: orders }] = await Promise.all([
    admin.from("earnings_ledger").select("profile_id, amount_agorot"),
    admin
      .from("orders")
      .select("id, gross_agorot, provider_fee_agorot, site_share_agorot, developer_pool_agorot, status, paid_at, app:apps(name), buyer:profiles!orders_buyer_id_fkey(username)")
      .order("created_at", { ascending: false })
      .limit(100)
  ]);

  const balances = new Map<string, number>();
  for (const r of ledger ?? []) balances.set(r.profile_id, (balances.get(r.profile_id) ?? 0) + r.amount_agorot);
  const positive = [...balances.entries()].filter(([, v]) => v > 0).map(([id, v]) => ({ id, amountAgorot: v }));

  const { data: names } = positive.length
    ? await admin.from("profiles").select("id, username").in("id", positive.map((p) => p.id))
    : { data: [] as { id: string; username: string }[] };
  const nameOf = new Map((names ?? []).map((n) => [n.id, n.username]));

  return (
    <BusinessAdminPanel
      balances={positive.map((p) => ({ profileId: p.id, username: nameOf.get(p.id) ?? "—", amountAgorot: p.amountAgorot }))}
      orders={(orders ?? []).map((o: any) => ({
        id: o.id,
        appName: o.app?.name ?? "—",
        buyerName: o.buyer?.username ?? "—",
        grossAgorot: o.gross_agorot,
        feeAgorot: o.provider_fee_agorot,
        siteAgorot: o.site_share_agorot,
        devAgorot: o.developer_pool_agorot,
        status: o.status,
        paidAt: o.paid_at
      }))}
    />
  );
}
