import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";

// סיכום הכנסות לאתר: תרומות Ko-fi (בדולר) ומכירות בחנות (בשקלים). מנהל בלבד.
// שני המטבעות לא מסוכמים יחד - כל אחד מוצג בנפרד.
export const dynamic = "force-dynamic";

export async function GET() {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  if (result.profile.role !== "admin") return NextResponse.json({ error: "רק מנהל" }, { status: 403 });

  const admin = createAdminSupabase();
  const [{ data: donations }, { data: orders }] = await Promise.all([
    admin.from("kofi_donations").select("kofi_transaction_id, amount, currency, from_name, status, received_at").order("received_at", { ascending: false }).limit(1000),
    admin
      .from("orders")
      .select("id, gross_agorot, provider_fee_agorot, site_share_agorot, developer_pool_agorot, status, paid_at, created_at, app:apps(name)")
      .order("created_at", { ascending: false })
      .limit(1000)
  ]);

  // תרומות: רק "granted" הן תרומות שהניבו PRO MAX. מסתכלים גם על כל מה שהגיע כדי לראות כמה נדחה ולמה.
  const usd = (d: { amount: string | null; currency: string | null }) => (d.currency === "USD" ? Number(d.amount) || 0 : 0);
  const granted = (donations ?? []).filter((d) => d.status === "granted");
  const donationsUsd = granted.reduce((s, d) => s + usd(d), 0);
  const statusCounts: Record<string, number> = {};
  for (const d of donations ?? []) statusCounts[d.status] = (statusCounts[d.status] ?? 0) + 1;

  // מכירות: רק הזמנות ששולמו נחשבות להכנסה. הזמנות שהוחזרו מופיעות בנפרד.
  const paid = (orders ?? []).filter((o) => o.status === "paid");
  const refunded = (orders ?? []).filter((o) => o.status === "refunded");
  const sum = (arr: any[], key: string) => arr.reduce((s, o) => s + (o[key] ?? 0), 0);

  return NextResponse.json({
    donations: {
      grantedCount: granted.length,
      totalUsd: donationsUsd,
      statusCounts,
      recent: (donations ?? []).slice(0, 50).map((d) => ({
        fromName: d.from_name,
        amount: d.amount,
        currency: d.currency,
        status: d.status,
        receivedAt: d.received_at
      }))
    },
    store: {
      paidCount: paid.length,
      grossAgorot: sum(paid, "gross_agorot"),
      providerFeeAgorot: sum(paid, "provider_fee_agorot"),
      siteShareAgorot: sum(paid, "site_share_agorot"),
      developerPoolAgorot: sum(paid, "developer_pool_agorot"),
      refundedCount: refunded.length,
      refundedGrossAgorot: sum(refunded, "gross_agorot"),
      recent: (orders ?? []).slice(0, 50).map((o: any) => ({
        appName: o.app?.name ?? "—",
        grossAgorot: o.gross_agorot,
        siteShareAgorot: o.site_share_agorot,
        status: o.status,
        at: o.paid_at ?? o.created_at
      }))
    }
  });
}
