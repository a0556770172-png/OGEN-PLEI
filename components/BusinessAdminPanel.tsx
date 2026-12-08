"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type Balance = { profileId: string; username: string; amountAgorot: number };
type Order = {
  id: string;
  appName: string;
  buyerName: string;
  grossAgorot: number;
  feeAgorot: number | null;
  siteAgorot: number | null;
  devAgorot: number | null;
  status: string;
  paidAt: string | null;
};

const ILS = (agorot: number | null) => (agorot == null ? "—" : `${(agorot / 100).toFixed(2)} ₪`);
const STATUS_LABEL: Record<string, string> = { pending: "ממתין", paid: "שולם", failed: "נכשל", refunded: "הוחזר" };

export default function BusinessAdminPanel({ balances, orders }: { balances: Balance[]; orders: Order[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(url: string, body: Record<string, string>, id: string, confirmText: string) {
    if (!confirm(confirmText)) return;
    setBusyId(id);
    setError(null);
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusyId(null);
    if (res.ok) router.refresh();
    else setError((await res.json().catch(() => ({}))).error || "שגיאה");
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8">
      <h1 className="text-3xl font-black">מסלול עסקי - ניהול</h1>
      {error && <p className="text-sm text-red-400">{error}</p>}

      <section className="card flex flex-col gap-3 p-6">
        <h2 className="text-lg font-bold text-white">יתרות למפתחים (להעברה בנקאית פעם בחודש)</h2>
        {balances.length === 0 ? (
          <p className="text-sm text-gray-400">אין יתרות פתוחות.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-right text-gray-400">
              <tr><th className="p-2">מפתח</th><th className="p-2">יתרה</th><th className="p-2"></th></tr>
            </thead>
            <tbody>
              {balances.map((b) => (
                <tr key={b.profileId} className="border-t border-white/10">
                  <td className="p-2 text-white">{b.username}</td>
                  <td className="p-2 text-primary-light">{ILS(b.amountAgorot)}</td>
                  <td className="p-2 text-left">
                    <button
                      disabled={busyId === b.profileId}
                      onClick={() => act("/api/admin/business/payout", { profileId: b.profileId }, b.profileId, `לרשום שהועברו ${ILS(b.amountAgorot)} ל-${b.username}? ההעברה עצמה נעשית בבנק.`)}
                      className="btn-ghost text-xs"
                    >
                      סמן כשולם
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card flex flex-col gap-3 p-6">
        <h2 className="text-lg font-bold text-white">הזמנות אחרונות</h2>
        <p className="text-xs text-gray-500">החזר כספי מבוצע בפורטל של Grow. כאן רושמים אותו כדי שהרווחים יתעדכנו.</p>
        {orders.length === 0 ? (
          <p className="text-sm text-gray-400">אין הזמנות עדיין.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-right text-gray-400">
              <tr>
                <th className="p-2">אפליקציה</th><th className="p-2">קונה</th><th className="p-2">סכום</th>
                <th className="p-2">עמלה</th><th className="p-2">לאתר</th><th className="p-2">למפתח</th>
                <th className="p-2">סטטוס</th><th className="p-2"></th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className="border-t border-white/10">
                  <td className="p-2 text-white">{o.appName}</td>
                  <td className="p-2 text-gray-300">{o.buyerName}</td>
                  <td className="p-2">{ILS(o.grossAgorot)}</td>
                  <td className="p-2">{ILS(o.feeAgorot)}</td>
                  <td className="p-2">{ILS(o.siteAgorot)}</td>
                  <td className="p-2">{ILS(o.devAgorot)}</td>
                  <td className="p-2">{STATUS_LABEL[o.status] ?? o.status}</td>
                  <td className="p-2 text-left">
                    {o.status === "paid" && (
                      <button
                        disabled={busyId === o.id}
                        onClick={() => act("/api/admin/business/refund", { orderId: o.id }, o.id, "לרשום החזר? ודאו קודם שההחזר בוצע בפורטל של Grow.")}
                        className="btn-ghost text-xs"
                      >
                        רישום החזר
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
