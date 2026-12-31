import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Crown, Rocket } from "lucide-react";
import { getCurrentProfile } from "@/lib/profile";
import { businessTrackReleased, isBusinessTrackVisible } from "@/lib/businessTrack";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/fetchAll";
import { getCurrentAgreement } from "@/lib/business/agreementStore";
import { canOpenBusiness, hasSignedAgreement } from "@/lib/business/account";
import { getBusinessSettings } from "@/lib/business/settings";
import BusinessLanding from "@/components/business/BusinessLanding";
import AgreementForm from "@/components/business/AgreementForm";
import BusinessDashboard, { type BizApp, type LedgerRow } from "@/components/business/BusinessDashboard";

export const dynamic = "force-dynamic";
export const metadata = { title: "המסלול העסקי", robots: { index: false } };

// המסלול העסקי: הסבר -> הסכם וחתימה -> החשבון. עד השחרור רק המנהל רואה (לאחרים 404).
export default async function BusinessPage() {
  const { user, profile } = await getCurrentProfile();
  if (!isBusinessTrackVisible(profile, await businessTrackReleased())) notFound();
  if (!user || !profile) redirect("/login?redirect=/business");

  const settings = await getBusinessSettings();
  const fee = { feePercent: settings.feePercent, feeFixedCents: settings.feeFixedCents };

  // מפתח שכבר מוכר ואיבד PRO MAX ממשיך לראות יתרה ולטפל בקונים; רק העלאה חדשה חסומה.
  const signed = !!profile.is_business && (await hasSignedAgreement(user.id));
  const eligible = canOpenBusiness(profile);
  if (!eligible && !signed) {
    const isDeveloper = profile.role === "developer";
    return (
      <BusinessLanding {...fee}>
        <section className="card flex flex-col items-start gap-4 border-gold/40 p-6 sm:p-8">
          <h2 className="flex items-center gap-2 text-2xl font-black text-white"><Crown className="h-6 w-6 text-gold" /> למה צריך PRO MAX?</h2>
          <p className="leading-relaxed text-gray-300">
            חשבון עסקי נפתח רק למפתחים עם PRO MAX, כדי להוכיח רצינות. ככה לא כל אחד יכול לגבות כסף על אפליקציה סתמית ולהציף את החנות,
            והקונים יודעים שמי שמוכר כאן עומד מאחורי העבודה שלו.
          </p>
          <div className="flex flex-wrap gap-3">
            {!isDeveloper && <Link href="/profile/become-developer" className="btn-ghost"><Rocket className="h-4 w-4" /> קודם: הרשמה כמפתח</Link>}
            <Link href="/pro-max" className="biz-btn">איך מקבלים PRO MAX</Link>
          </div>
        </section>
      </BusinessLanding>
    );
  }

  const admin = createAdminSupabase();
  const { data: account } = await admin.from("business_accounts").select("paypal_email, payout_method").eq("profile_id", user.id).maybeSingle();

  if (!signed) {
    const agreement = await getCurrentAgreement();
    return (
      <BusinessLanding {...fee}>
        <AgreementForm version={agreement.version} clauses={agreement.clauses} initialPaypal={account?.paypal_email ?? ""} />
      </BusinessLanding>
    );
  }

  const [{ data: apps }, { data: ledger }, { data: orders }] = await Promise.all([
    admin.from("apps").select("id, name, status, review_note, price_cents, delivery_type, sales_frozen_at, app_secrets(contact, instructions)").eq("developer_id", user.id).not("price_cents", "is", null).neq("status", "archived").order("created_at", { ascending: false }),
    fetchAll<LedgerRow>((from, to) => admin.from("earnings_ledger").select("kind, amount_cents, created_at").eq("profile_id", user.id).order("created_at", { ascending: false }).order("id").range(from, to)),
    fetchAll<{ app_id: string; developer_pool_cents: number | null }>((from, to) => admin.from("orders").select("app_id, developer_pool_cents").eq("developer_id", user.id).eq("status", "paid").order("id").range(from, to))
  ]);

  const count = (appId: string, used: boolean) => {
    const q = admin.from("license_keys").select("id", { count: "exact", head: true }).eq("app_id", appId);
    return used ? q.not("assigned_at", "is", null) : q.is("assigned_at", null);
  };
  const rows: BizApp[] = await Promise.all(
    ((apps ?? []) as any[]).map(async (a) => {
      const mine = orders.filter((o) => o.app_id === a.id);
      const secret = Array.isArray(a.app_secrets) ? a.app_secrets[0] : a.app_secrets;
      const [free, used] = a.delivery_type === "key" ? await Promise.all([count(a.id, false), count(a.id, true)]) : [{ count: 0 }, { count: 0 }];
      return {
        id: a.id, name: a.name, status: a.status, frozen: !!a.sales_frozen_at, reviewNote: a.review_note, priceCents: a.price_cents, delivery: a.delivery_type,
        sales: mine.length, earnedCents: mine.reduce((s, o) => s + (o.developer_pool_cents ?? 0), 0),
        freeKeys: free.count ?? 0, usedKeys: used.count ?? 0, contact: secret?.contact ?? "", instructions: secret?.instructions ?? ""
      };
    })
  );

  const month = new Date().toISOString().slice(0, 7);
  return (
    <BusinessDashboard
      balanceCents={ledger.reduce((s, r) => s + r.amount_cents, 0)}
      monthCents={ledger.filter((r) => r.kind !== "payout" && r.created_at.startsWith(month)).reduce((s, r) => s + r.amount_cents, 0)}
      totalSales={orders.length}
      ledger={ledger.slice(0, 50)}
      apps={rows}
      account={{ paypalEmail: account?.paypal_email ?? "", method: account?.payout_method === "bank" ? "bank" : "paypal" }}
      usdIlsRate={settings.usdIlsRate}
      canUpload={eligible}
    />
  );
}
