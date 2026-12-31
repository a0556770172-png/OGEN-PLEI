"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, PenLine } from "lucide-react";
import SignaturePad from "./SignaturePad";
import type { Clause } from "@/lib/business/agreement";

// ההסכם: אישור נפרד לכל סעיף, שם מלא, PayPal וחתימה אישית. אין "אשר הכל" בכוונה.
export default function AgreementForm({ version, clauses, initialPaypal = "" }: { version: number; clauses: Clause[]; initialPaypal?: string }) {
  const router = useRouter();
  const [accepted, setAccepted] = useState<Set<string>>(new Set());
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [paypalEmail, setPaypalEmail] = useState(initialPaypal);
  const [signature, setSignature] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const left = clauses.length - accepted.size;

  function toggle(id: string) {
    setAccepted((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (left) return setError(`נשארו ${left} סעיפים לאישור`);
    if (!signature) return setError("חסרה חתימה");
    setBusy(true);
    setError("");
    const res = await fetch("/api/business/enable", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version, accepted: [...accepted], fullName, phone, paypalEmail, signature })
    }).catch(() => null);
    if (res?.ok) {
      router.refresh();
      window.scrollTo({ top: 0 });
      return;
    }
    setBusy(false);
    setError((await res?.json().catch(() => null))?.error || "השמירה נכשלה, נסו שוב");
  }

  return (
    <form onSubmit={submit} id="agreement" className="card flex scroll-mt-24 flex-col gap-6 p-6 sm:p-8">
      <div>
        <h2 className="text-2xl font-black text-white">ההסכם</h2>
        <p className="mt-1 text-sm text-gray-400">קראו כל סעיף וסמנו שאתם מסכימים לו. רק אחרי אישור כל הסעיפים וחתימה אישית ייפתח החשבון. האתר עצמו ממשיך להיות חינמי כמו תמיד, והמסלול הזה הוא רק תוספת.</p>
      </div>
      <ol className="flex flex-col gap-3">
        {clauses.map((c, i) => {
          const on = accepted.has(c.id);
          return (
            <li key={c.id} className={`rounded-xl border p-4 transition ${on ? "border-accent/50 bg-accent/5" : "border-border bg-surface2"}`}>
              <h3 className="font-bold text-white">{i + 1}. {c.title}</h3>
              <p className="mt-1 text-sm leading-relaxed whitespace-pre-line text-gray-300">{c.text}</p>
              <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-sm font-bold text-white">
                <input type="checkbox" checked={on} onChange={() => toggle(c.id)} className="h-5 w-5 accent-primary" />
                קראתי ואני מסכים לסעיף {i + 1}
              </label>
            </li>
          );
        })}
      </ol>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm text-gray-400">
          שם פרטי ושם משפחה
          <input required value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={100} autoComplete="name" className="input-field" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm text-gray-400">
          מספר טלפון
          <input required type="tel" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={25} autoComplete="tel" className="input-field" />
          <span className="text-xs text-gray-500">כדי שצוות האתר יוכל להשיג אתכם. לא מוצג לקונים.</span>
        </label>
        <label className="flex flex-col gap-1.5 text-sm text-gray-400 sm:col-span-2">
          כתובת המייל של ה-PayPal שלך
          <input required type="email" dir="ltr" value={paypalEmail} onChange={(e) => setPaypalEmail(e.target.value)} maxLength={200} className="input-field" />
          <span className="text-xs text-gold">חשוב מאוד: חשבון פעיל, בדיוק בכתובת הזו. לשם נעביר את הכסף שתרוויחו.</span>
        </label>
      </div>
      <div>
        <p className="mb-1.5 text-sm text-gray-400">חתימה אישית</p>
        <SignaturePad onChange={setSignature} />
      </div>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <button type="submit" disabled={busy || left > 0 || !signature} className="biz-btn self-start">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PenLine className="h-4 w-4" />}
        {left ? `נשארו ${left} סעיפים לאישור` : "חתימה ופתיחת החשבון"}
      </button>
    </form>
  );
}
