"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ChevronDown, Loader2, Upload } from "lucide-react";
import { usd } from "@/lib/payments/split";
import { PAYMENTS } from "@/lib/constants";
import LicenseTools from "./LicenseTools";
import { DELIVERY_LABEL, priceToCents } from "./PaidFields";
import type { DeliveryType } from "@/lib/business/validate";

export type BizApp = {
  id: string; name: string; status: string; frozen: boolean; reviewNote: string | null; priceCents: number; delivery: DeliveryType;
  sales: number; earnedCents: number; freeKeys: number; usedKeys: number; contact: string; instructions: string;
};
export type LedgerRow = { kind: string; amount_cents: number; created_at: string };

const STATUS: Record<string, string> = { pending: "בבדיקה", approved: "למכירה", rejected: "לא אושרה", archived: "בארכיון" };
const KIND: Record<string, string> = { sale: "מכירה", refund: "החזר לקונה", payout: "הועבר אליך", fee_adjust: "תיקון עמלה" };

async function post(url: string, body: unknown): Promise<{ error?: string; added?: number }> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({}));
  return res?.ok ? j : { error: j?.error || "השמירה נכשלה, נסו שוב" };
}

export default function BusinessDashboard({ balanceCents, monthCents, totalSales, ledger, apps, account, usdIlsRate, canUpload = true }: {
  balanceCents: number; monthCents: number; totalSales: number; ledger: LedgerRow[]; apps: BizApp[];
  account: { paypalEmail: string; method: "paypal" | "bank" }; usdIlsRate: number; canUpload?: boolean;
}) {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8">
      <section className="biz-hero flex flex-col gap-6 rounded-3xl border border-gold/30 p-6 sm:flex-row sm:items-end sm:justify-between sm:p-8">
        <div>
          <h1 className="text-lg font-bold text-gray-300">החשבון העסקי</h1>
          <p className="mt-2 text-5xl font-black text-gold" dir="ltr">{usd(balanceCents)}</p>
          <p className="mt-2 text-sm text-gray-400">יתרה להעברה בסביבות הראשון לחודש</p>
          <p className="mt-1 text-sm text-gray-400">החודש: <b className="text-white" dir="ltr">{usd(monthCents)}</b> · מכירות בסך הכול: <b className="text-white">{totalSales}</b></p>
        </div>
        <div className="flex flex-col gap-2">
          {canUpload
            ? <Link href="/business/upload" className="biz-btn"><Upload className="h-4 w-4" /> העלאת אפליקציה בתשלום</Link>
            : <p className="max-w-xs text-sm text-gold">כדי להעלות אפליקציות חדשות ולשנות מחירים צריך PRO MAX. המכירות והיתרה ממשיכות כרגיל.</p>}
          <Link href="/support?business=1" className="btn-ghost justify-center text-sm">פנייה עסקית לצוות</Link>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-black text-white">האפליקציות שלי למכירה</h2>
        {apps.length === 0 ? (
          <p className="card p-6 text-sm text-gray-400">עוד לא העלית אפליקציה בתשלום. אחרי ההעלאה היא תופיע כאן, עם המכירות והמפתחות שלה.</p>
        ) : apps.map((a) => <AppRow key={a.id} app={a} />)}
      </section>

      <PayoutDetails account={account} balanceCents={balanceCents} usdIlsRate={usdIlsRate} />

      <section className="card p-6">
        <h2 className="text-xl font-black text-white">תנועות אחרונות</h2>
        {ledger.length === 0 ? <p className="mt-2 text-sm text-gray-400">כאן תופיע כל מכירה, החזר והעברה.</p> : (
          <ul className="mt-3 divide-y divide-border text-sm">
            {ledger.map((r, i) => (
              <li key={i} className="flex justify-between py-2.5">
                <span className="text-gray-300">{KIND[r.kind] ?? r.kind} <span className="text-gray-500">{new Date(r.created_at).toLocaleDateString("he-IL")}</span></span>
                <span dir="ltr" className={`font-bold tabular-nums ${r.amount_cents < 0 ? "text-gray-400" : "text-accent"}`}>{usd(r.amount_cents)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function AppRow({ app }: { app: BizApp }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState(String(app.priceCents / 100));
  const [contact, setContact] = useState(app.contact);
  const [instructions, setInstructions] = useState(app.instructions);
  const [keys, setKeys] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function save(body: Record<string, unknown>, done: (r: { added?: number }) => string) {
    setBusy(true);
    const r = await post(`/api/business/apps/${app.id}`, body);
    setBusy(false);
    setMsg(r.error ?? done(r));
    if (!r.error) router.refresh();
  }

  return (
    <article className="card overflow-hidden">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full flex-wrap items-center gap-x-5 gap-y-1 p-5 text-right">
        <span className="min-w-0 flex-1 truncate text-lg font-bold text-white">{app.name}</span>
        <span className={`text-sm font-bold ${app.status === "approved" && !app.frozen ? "text-accent" : app.status === "rejected" ? "text-red-400" : "text-gold"}`}>{app.frozen && app.status === "approved" ? "מוקפאת" : STATUS[app.status] ?? app.status}</span>
        <span className="text-sm text-gray-400" dir="ltr">{usd(app.priceCents)}</span>
        <span className="text-sm text-gray-400">{app.sales} מכירות, <span dir="ltr">{usd(app.earnedCents)}</span></span>
        <ChevronDown className={`h-5 w-5 text-gray-400 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {app.status === "rejected" && app.reviewNote && <p className="px-5 pb-4 text-sm text-red-400">הסיבה: {app.reviewNote}</p>}
      {app.frozen && (
        <p className="px-5 pb-4 text-sm text-gold">
          האפליקציה לא נקנתה {PAYMENTS.unsoldAlertDays} יום, ולכן המכירה מוקפאת עד לבירור. מי שכבר קנה ממשיך להשתמש כרגיל. <Link href="/support?business=1" className="underline">פנייה לצוות</Link>
        </p>
      )}
      {app.delivery === "key" && app.freeKeys <= 5 && (
        <p className="flex items-center gap-1.5 px-5 pb-4 text-sm text-gold"><AlertTriangle className="h-4 w-4" /> {app.freeKeys ? `נשארו ${app.freeKeys} מפתחות.` : "נגמרו המפתחות, והמכירה נעצרה."} הוסיפו מפתחות.</p>
      )}
      {open && (
        <div className="flex flex-col gap-5 border-t border-border p-5">
          <div className="flex flex-wrap items-center gap-3 text-sm text-gray-400">
            <span>מסירה: {DELIVERY_LABEL[app.delivery]}</span>
            <Link href={`/apps/${app.id}`} className="text-primary-light hover:underline">עמוד האפליקציה</Link>
            <Link href={`/dashboard/developer/apps/${app.id}/edit`} className="text-primary-light hover:underline">עריכה וגרסה חדשה</Link>
          </div>
          <form onSubmit={(e) => { e.preventDefault(); const c = priceToCents(price); if (c === null) return setMsg(`המחיר חייב להיות בין ${PAYMENTS.minPriceCents / 100}$ ל-${PAYMENTS.maxPriceCents / 100}$`); save({ priceCents: c }, () => "המחיר עודכן"); }} className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1.5 text-sm text-gray-400">מחיר בדולרים
              <input value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" dir="ltr" className="input-field w-32" />
            </label>
            <button disabled={busy} className="btn-ghost text-sm">עדכון מחיר</button>
          </form>
          <form onSubmit={(e) => { e.preventDefault(); save({ contact, instructions }, () => "הפרטים נשמרו"); }} className="flex flex-col gap-3">
            {app.delivery === "contact" && (
              <label className="flex flex-col gap-1.5 text-sm text-gray-400">יצירת קשר (רק קונים רואים)
                <input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={500} className="input-field" />
              </label>
            )}
            <label className="flex flex-col gap-1.5 text-sm text-gray-400">הוראות לקונה אחרי התשלום
              <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={2000} rows={3} className="input-field" />
            </label>
            <button disabled={busy} className="btn-ghost self-start text-sm">שמירת הפרטים</button>
          </form>
          {app.delivery === "key" && (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-gray-300">מפתחות: <b className="text-white">{app.freeKeys}</b> פנויים, <b className="text-white">{app.usedKeys}</b> נמכרו</p>
              <LicenseTools keys={keys} onKeys={setKeys} />
              <div className="flex flex-wrap gap-2">
                <button disabled={busy || !keys.trim()} onClick={() => save({ keys }, (r) => { setKeys(""); return `נוספו ${r.added} מפתחות`; })} className="btn-primary text-sm disabled:opacity-50">הוספת המפתחות לאתר</button>
                {app.freeKeys > 0 && (
                  <button disabled={busy} onClick={() => confirm(`למחוק ${app.freeKeys} מפתחות שלא נמכרו? אי אפשר לשחזר אותם.`) && save({ deleteUnusedKeys: true }, () => "המפתחות הפנויים נמחקו")} className="btn-ghost text-sm">מחיקת הפנויים</button>
                )}
              </div>
            </div>
          )}
          <p role="status" className="flex items-center gap-2 text-sm text-gray-300">{busy && <Loader2 className="h-4 w-4 animate-spin" />} {msg}</p>
        </div>
      )}
    </article>
  );
}

function PayoutDetails({ account, balanceCents, usdIlsRate }: { account: { paypalEmail: string; method: "paypal" | "bank" }; balanceCents: number; usdIlsRate: number }) {
  const [email, setEmail] = useState(account.paypalEmail);
  const [method, setMethod] = useState(account.method);
  const [msg, setMsg] = useState("");
  const bankOk = (balanceCents / 100) * usdIlsRate >= PAYMENTS.bankMinIls;
  return (
    <form
      onSubmit={async (e) => { e.preventDefault(); const r = await post("/api/business/payout-details", { paypalEmail: email, payoutMethod: method }); setMsg(r.error ?? "נשמר"); }}
      className="card flex flex-col gap-4 p-6"
    >
      <h2 className="text-xl font-black text-white">לאן להעביר את הכסף</h2>
      <label className="flex flex-col gap-1.5 text-sm text-gray-400">כתובת ה-PayPal שלך
        <input type="email" required dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} className="input-field max-w-md" />
      </label>
      <label className="flex items-start gap-2 text-sm text-gray-300">
        <input type="checkbox" checked={method === "bank"} disabled={!bankOk && method !== "bank"} onChange={(e) => setMethod(e.target.checked ? "bank" : "paypal")} className="mt-0.5 h-4 w-4 accent-primary" />
        <span>בקשה מיוחדת: העברה בנקאית
          <span className="block text-xs text-gray-500">רק מיתרה של {PAYMENTS.bankMinIls} ₪ ומעלה. נתאם איתך את פרטי הבנק בפנייה אישית, ולא שומרים אותם באתר.</span>
        </span>
      </label>
      <div className="flex items-center gap-3"><button className="btn-primary text-sm">שמירה</button><span role="status" className="text-sm text-gray-400">{msg}</span></div>
    </form>
  );
}
