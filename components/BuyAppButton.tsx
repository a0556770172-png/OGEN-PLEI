"use client";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { CheckCircle2, Copy, ExternalLink, Loader2, ShoppingCart, X } from "lucide-react";
import { usd } from "@/lib/payments/split";
import { copyText } from "@/lib/business/clipboard";

type Purchase = { status: string; isOwner?: boolean; deliveryType?: string; licenseKey?: string | null; contact?: string | null; instructions?: string | null };
type Checkout = { code: string; priceCents: number; payUrl: string; validDays: number };

// אזור הפעולה של אפליקציה בתשלום: הורדה (כשהיא פתוחה), קנייה, ומה שהקונה קיבל אחרי התשלום.
// הקובץ עצמו והמפתחות מוגנים בשרת - כאן זו רק התצוגה.
export default function BuyAppButton({
  appId,
  priceCents,
  deliveryType,
  frozen = false,
  canDownload = false,
  download,
  extra
}: {
  appId: string;
  priceCents: number;
  deliveryType: "file" | "key" | "contact";
  // הוקפאה ע"י המנהל - אי אפשר לקנות עד לבירור
  frozen?: boolean;
  // בעלים או צוות - רואים את ההורדה גם בלי לקנות
  canDownload?: boolean;
  download: React.ReactNode;
  extra?: React.ReactNode;
}) {
  const [purchase, setPurchase] = useState<Purchase | null>(null);
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wentToPay, setWentToPay] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/store/orders/${appId}`, { cache: "no-store" }).catch(() => null);
    setPurchase(res?.ok ? await res.json() : { status: "none" });
  }, [appId]);
  useEffect(() => { refresh(); }, [refresh]);

  const paid = purchase?.status === "paid";
  // כשהחלון פתוח בודקים כל 5 שניות אם התשלום נקלט
  useEffect(() => {
    if (!open || paid) return;
    const id = setInterval(refresh, 5000);
    return () => clearInterval(id);
  }, [open, paid, refresh]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  async function start() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/store/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ appId }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (res?.status === 401) {
      window.location.href = `/login?redirect=${encodeURIComponent(`/apps/${appId}`)}`;
      return;
    }
    if (!res?.ok) return setError(j?.error || "לא הצלחנו לפתוח את התשלום, נסו שוב");
    setCheckout(j);
    setWentToPay(false);
    setOpen(true);
  }

  function goPay() {
    if (!checkout) return;
    // קודם ההעתקה ומיד הפתיחה, באותה לחיצה - אחרת הדפדפן חוסם את החלון
    copyText(checkout.code).then(setCopied);
    window.open(checkout.payUrl, "_blank", "noopener");
    setWentToPay(true);
  }

  const showDownload = canDownload || !!purchase?.isOwner || paid || (deliveryType !== "file" && !frozen);

  return (
    <div className="flex w-full flex-col items-center gap-3 sm:items-start">
      <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
        {!paid && frozen && <p className="text-sm font-bold text-gold">המכירה מוקפאת כרגע</p>}
        {!paid && !frozen && (
          <button onClick={start} disabled={busy} className="biz-btn">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShoppingCart className="h-4 w-4" />}
            {deliveryType === "file" ? "קנייה" : "קניית הפעלה"} <span dir="ltr">{usd(priceCents)}</span>
          </button>
        )}
        {showDownload ? download : extra}
      </div>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {paid && purchase && <Purchased p={purchase} />}

      {open && checkout && typeof document !== "undefined" && createPortal(
        <div dir="rtl" role="dialog" aria-modal="true" aria-label="קניית האפליקציה" onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) setOpen(false); }} className="fixed inset-0 z-[200] flex items-center justify-center overflow-y-auto bg-black/75 p-4">
          <div className="card relative m-auto w-full max-w-md p-6">
            <button onClick={() => setOpen(false)} aria-label="סגירה" className="absolute left-4 top-4 text-gray-400 hover:text-white"><X className="h-5 w-5" /></button>
            {paid && purchase ? (
              <div className="flex flex-col items-center gap-3 text-center">
                <CheckCircle2 className="h-12 w-12 text-accent" />
                <h2 className="text-xl font-black text-white">התשלום נקלט</h2>
                <Purchased p={purchase} />
                <button onClick={() => setOpen(false)} className="btn-primary">סגירה</button>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <h2 className="pl-8 text-xl font-black text-white">תשלום של <span dir="ltr">{usd(checkout.priceCents)}</span></h2>
                <ol className="flex list-decimal flex-col gap-2 ps-5 text-sm leading-relaxed text-gray-300">
                  <li>לחצו על הכפתור. הקוד יועתק לבד ודף התשלום ייפתח.</li>
                  <li>בדף התשלום רשמו את הסכום <b className="text-white" dir="ltr">{usd(checkout.priceCents)}</b>.</li>
                  <li>הדביקו את הקוד בשדה ההודעה (Message) ושלמו ב-PayPal או בכרטיס.</li>
                </ol>
                <button onClick={() => copyText(checkout.code).then(setCopied)} className="flex items-center justify-between rounded-xl border border-gold/40 bg-gold/10 px-4 py-3">
                  <span className="font-mono text-lg font-black text-gold" dir="ltr">{checkout.code}</span>
                  <span className="inline-flex items-center gap-1 text-xs text-gray-400"><Copy className="h-3.5 w-3.5" /> {copied ? "הועתק" : "העתקה"}</span>
                </button>
                <button onClick={goPay} className="biz-btn w-full"><ExternalLink className="h-4 w-4" /> העתקת הקוד ומעבר לתשלום</button>
                {purchase?.status === "underpaid" ? (
                  <p className="text-sm text-red-400">התקבל סכום נמוך מהמחיר. שלמו עכשיו את ההפרש עם אותו קוד.</p>
                ) : wentToPay ? (
                  <p className="flex items-center gap-2 text-sm text-gray-400"><Loader2 className="h-4 w-4 animate-spin" /> מחכים לתשלום. ברגע שייקלט, זה יופיע כאן.</p>
                ) : null}
                <p className="text-xs leading-relaxed text-gray-500">
                  בלי הקוד לא נדע שהתשלום שלך. הקוד תקף {checkout.validDays} ימים. שילמת ושום דבר לא קרה? <Link href="/support" className="underline">כתבו לתמיכה</Link>.
                </p>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

function Purchased({ p }: { p: Purchase }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex w-full max-w-md flex-col gap-2 rounded-xl border border-accent/40 bg-accent/5 p-4 text-right text-sm text-gray-300">
      <p className="flex items-center gap-1.5 font-bold text-accent"><CheckCircle2 className="h-4 w-4" /> קנית את האפליקציה</p>
      {p.deliveryType === "file" && <p>ההורדה פתוחה עבורך.</p>}
      {p.deliveryType === "key" && (p.licenseKey ? (
        <button onClick={() => copyText(p.licenseKey!).then(setCopied)} className="flex items-center justify-between gap-3 rounded-lg bg-surface2 px-3 py-2">
          <span className="break-all font-mono font-bold text-white" dir="ltr">{p.licenseKey}</span>
          <span className="shrink-0 text-xs text-gray-400">{copied ? "הועתק" : "העתקה"}</span>
        </button>
      ) : <p>מפתח ההפעלה יופיע כאן ברגע שהמפתח יוסיף מפתחות. תקבלו אותו בלי לשלם שוב.</p>)}
      {p.deliveryType === "contact" && p.contact && <p>להפעלה פנו למפתח: <b className="text-white">{p.contact}</b></p>}
      {p.instructions && <p className="whitespace-pre-wrap">{p.instructions}</p>}
    </div>
  );
}
