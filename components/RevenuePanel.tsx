"use client";
import { useEffect, useState } from "react";
import { usd } from "@/lib/payments/split";

type Data = {
  donations: {
    grantedCount: number;
    totalUsd: number;
    statusCounts: Record<string, number>;
    recent: { fromName: string | null; amount: string | null; currency: string | null; status: string; receivedAt: string }[];
  };
  store: {
    paidCount: number;
    grossCents: number;
    providerFeeCents: number;
    siteShareCents: number;
    developerPoolCents: number;
    refundedCount: number;
    refundedGrossCents: number;
    recent: { appName: string; grossCents: number; siteShareCents: number | null; status: string; at: string }[];
  };
};

const USD = (n: number) => `${n.toFixed(2)} $`;
const STATUS: Record<string, string> = {
  granted: "הוענק PRO MAX",
  no_code: "בלי קוד",
  invalid_or_used_code: "קוד לא תקין או כבר נוצל",
  too_small_or_wrong_currency: "סכום קטן מדי או מטבע שגוי",
  already_pro_max: "כבר היה לו PRO MAX",
  revoked_needs_review: "הוסר ידנית - ממתין לבדיקה",
  received: "התקבלה (לא עובדה)",
  app_paid: "קניית אפליקציה",
  app_underpaid: "אפליקציה: שולם פחות מהמחיר",
  app_already: "אפליקציה: תשלום כפול - צריך החזר",
  app_unknown_code: "אפליקציה: קוד לא מוכר",
  app_missing: "אפליקציה: ההזמנה לא נמצאה",
  app_wrong_currency: "אפליקציה: מטבע שגוי",
  app_expired: "אפליקציה: הקוד פג והמחיר עלה",
  resolved: "טופל ידנית"
};
const PAY_STATUS: Record<string, string> = { paid: "שולם", refunded: "הוחזר", pending: "ממתין לתשלום", underpaid: "שולם חלקית" };

// טאב "הכנסות" בדף הניהול: תרומות Ko-fi ומכירות בחנות.
export default function RevenuePanel() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/revenue")
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "שגיאה בטעינה");
        setData(j);
      })
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <p className="text-red-400">{error}</p>;
  if (!data) return <p className="text-gray-400">טוען...</p>;

  return (
    <div className="flex flex-col gap-8">
      <h2 className="text-2xl font-black text-white">הכנסות</h2>
      <p className="text-sm text-gray-500">
        הכול בדולרים. כמה מגיע לכל מפתח, ותשלומים לבדיקה - בטאב "מסלול עסקי". עמלות התשלום הן הערכה, עד שמתקנים אותן.
      </p>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="card p-5">
          <p className="text-sm text-gray-400">תרומות שהוענק בהן PRO MAX</p>
          <p className="text-2xl font-black text-gold">{USD(data.donations.totalUsd)}</p>
          <p className="text-xs text-gray-500">{data.donations.grantedCount} תרומות</p>
        </div>
        <div className="card p-5">
          <p className="text-sm text-gray-400">מכירות בחנות ששולמו</p>
          <p className="text-2xl font-black text-primary-light">{usd(data.store.grossCents)}</p>
          <p className="text-xs text-gray-500">{data.store.paidCount} הזמנות</p>
        </div>
        <div className="card p-5">
          <p className="text-sm text-gray-400">חלק האתר ממכירות (15% מהמחיר)</p>
          <p className="text-2xl font-black text-white">{usd(data.store.siteShareCents)}</p>
          <p className="text-xs text-gray-500">למפתחים: {usd(data.store.developerPoolCents)}</p>
        </div>
      </section>

      <section className="card flex flex-col gap-3 p-6">
        <h3 className="text-lg font-bold text-white">תרומות Ko-fi אחרונות</h3>
        <p className="text-xs text-gray-500">
          סטטוסים: {Object.entries(data.donations.statusCounts).map(([k, v]) => `${STATUS[k] ?? k} (${v})`).join(" · ") || "אין עדיין"}
        </p>
        {data.donations.recent.length === 0 ? (
          <p className="text-sm text-gray-400">עדיין לא התקבלו תרומות.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-right text-gray-400">
              <tr><th className="p-2">תאריך</th><th className="p-2">שם התורם</th><th className="p-2">סכום</th><th className="p-2">סטטוס</th></tr>
            </thead>
            <tbody>
              {data.donations.recent.map((d, i) => (
                <tr key={i} className="border-t border-white/10">
                  <td className="p-2">{new Date(d.receivedAt).toLocaleString("he-IL")}</td>
                  <td className="p-2 text-white">{d.fromName ?? "—"}</td>
                  <td className="p-2">{d.amount ?? "—"} {d.currency ?? ""}</td>
                  <td className="p-2">{STATUS[d.status] ?? d.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card flex flex-col gap-3 p-6">
        <h3 className="text-lg font-bold text-white">מכירות אחרונות בחנות</h3>
        <p className="text-xs text-gray-500">
          הוחזרו: {data.store.refundedCount} הזמנות ({usd(data.store.refundedGrossCents)}). עמלת ספק התשלום שנצברה: {usd(data.store.providerFeeCents)}.
        </p>
        {data.store.recent.length === 0 ? (
          <p className="text-sm text-gray-400">עדיין אין מכירות.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-right text-gray-400">
              <tr><th className="p-2">תאריך</th><th className="p-2">אפליקציה</th><th className="p-2">סכום</th><th className="p-2">לאתר</th><th className="p-2">סטטוס</th></tr>
            </thead>
            <tbody>
              {data.store.recent.map((s, i) => (
                <tr key={i} className="border-t border-white/10">
                  <td className="p-2">{new Date(s.at).toLocaleString("he-IL")}</td>
                  <td className="p-2 text-white">{s.appName}</td>
                  <td className="p-2">{usd(s.grossCents)}</td>
                  <td className="p-2">{s.siteShareCents == null ? "—" : usd(s.siteShareCents)}</td>
                  <td className="p-2">{PAY_STATUS[s.status] ?? s.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
