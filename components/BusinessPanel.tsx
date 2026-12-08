"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Briefcase, Coins, Loader2 } from "lucide-react";

type Earnings = { balanceAgorot: number; recent: { kind: string; amount_agorot: number; created_at: string }[] };

const KIND_LABEL: Record<string, string> = { sale: "מכירה", refund: "החזר", payout: "העברה למפתח" };

// פאנל החשבון העסקי בפרופיל. מוצג רק כשהמסלול העסקי גלוי למשתמש (או למנהל).
export default function BusinessPanel({
  visible,
  isProMax,
  isBusiness
}: {
  visible: boolean;
  isProMax: boolean;
  isBusiness: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [earnings, setEarnings] = useState<Earnings | null>(null);

  useEffect(() => {
    if (!visible || !isBusiness) return;
    fetch("/api/business/earnings").then((r) => r.json()).then(setEarnings).catch(() => {});
  }, [visible, isBusiness]);

  if (!visible) return null;

  async function openBusiness() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/business/enable", { method: "POST" });
    setBusy(false);
    if (res.ok) router.refresh();
    else setError((await res.json().catch(() => ({}))).error || "שגיאה בפתיחת החשבון");
  }

  if (!isBusiness && !isProMax) return null;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-2 text-lg font-bold text-white">
        <Briefcase className="h-5 w-5 text-primary-light" /> חשבון עסקי (אפליקציות בתשלום)
      </div>
      <div className="card flex flex-col gap-4 p-6">
        {isBusiness && (
          <>
            <p className="text-sm text-gray-400">
              כשמעלים אפליקציה עם מחיר, היא מופיעה בחנות ובמדף הפרימיום. האתר מקבל 35% מהנטו (אחרי עמלת הסליקה), והשאר למפתח.
              ההעברות למפתחים מתבצעות פעם בחודש.
            </p>
            <div className="flex items-center gap-2 text-white">
              <Coins className="h-5 w-5 text-gold" />
              <span className="font-bold">יתרה: {earnings ? (earnings.balanceAgorot / 100).toFixed(2) : "..."} ₪</span>
            </div>
            {earnings && earnings.recent.length > 0 && (
              <ul className="flex flex-col gap-1 text-sm text-gray-400">
                {earnings.recent.slice(0, 20).map((r, i) => (
                  <li key={i} className="flex justify-between">
                    <span>{KIND_LABEL[r.kind] ?? r.kind} · {new Date(r.created_at).toLocaleDateString("he-IL")}</span>
                    <span className={r.amount_agorot < 0 ? "text-red-400" : "text-primary-light"}>
                      {(r.amount_agorot / 100).toFixed(2)} ₪
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        {!isBusiness && isProMax && (
          <>
            <p className="text-sm text-gray-400">חשבון PRO MAX יכול לפתוח חשבון עסקי ולפרסם אפליקציות בתשלום.</p>
            <button onClick={openBusiness} disabled={busy} className="btn-primary flex items-center gap-2 self-start">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} פתיחת חשבון עסקי
            </button>
          </>
        )}

        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
    </section>
  );
}
