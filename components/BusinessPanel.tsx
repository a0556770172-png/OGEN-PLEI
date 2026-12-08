"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Briefcase, Coins, Heart, Loader2 } from "lucide-react";

type Earnings = { balanceAgorot: number; recent: { kind: string; amount_agorot: number; created_at: string }[] };
type KofiCode = { code?: string; expiresAt?: string; kofiUrl?: string; amountUsd?: number; alreadyProMax?: boolean; error?: string };

const KIND_LABEL: Record<string, string> = { sale: "מכירה", refund: "החזר", payout: "העברה למפתח" };

// פאנל המסלול העסקי בפרופיל. מוצג רק כשהמסלול גלוי למשתמש (או למנהל).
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
  const [kofi, setKofi] = useState<KofiCode | null>(null);

  useEffect(() => {
    if (!visible) return;
    if (isBusiness) {
      fetch("/api/business/earnings").then((r) => r.json()).then(setEarnings).catch(() => {});
    } else if (!isProMax) {
      fetch("/api/pro-max/kofi-code").then((r) => r.json()).then(setKofi).catch(() => {});
    }
  }, [visible, isBusiness, isProMax]);

  if (!visible) return null;

  async function openBusiness() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/business/enable", { method: "POST" });
    setBusy(false);
    if (res.ok) router.refresh();
    else setError((await res.json().catch(() => ({}))).error || "שגיאה בפתיחת החשבון");
  }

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

        {!isBusiness && !isProMax && (
          <>
            <p className="text-sm text-gray-400">
              כדי לפתוח חשבון עסקי צריך PRO MAX. אפשר לקבל אותו מהורדות האפליקציות שלכם, או בתרומה חד-פעמית של {kofi?.amountUsd ?? 3}$ לאתר.
            </p>
            {kofi?.code && kofi.kofiUrl && (
              <div className="flex flex-col gap-2 rounded-xl border border-white/10 p-4">
                <p className="text-sm text-white">
                  1. העתיקו את הקוד: <span className="font-mono font-bold text-gold">{kofi.code}</span>
                </p>
                <p className="text-sm text-white">2. בתרומה ב-Ko-fi, הדביקו את הקוד בשדה ההודעה.</p>
                <a href={kofi.kofiUrl} target="_blank" rel="noopener noreferrer" className="btn-primary flex items-center gap-2 self-start">
                  <Heart className="h-4 w-4" /> לתרומה ב-Ko-fi
                </a>
                <p className="text-xs text-gray-500">הקוד תקף 7 ימים וניתן לשימוש פעם אחת. אחרי התרומה PRO MAX יינתן אוטומטית.</p>
              </div>
            )}
          </>
        )}

        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
    </section>
  );
}
