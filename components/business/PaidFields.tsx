"use client";
import { KeyRound, Lock, MessageCircle } from "lucide-react";
import LicenseTools from "./LicenseTools";
import { PAYMENTS } from "@/lib/constants";
import { estimateFeeCents, splitSale, usd } from "@/lib/payments/split";
import type { DeliveryType } from "@/lib/business/validate";

export type PaidValues = { price: string; delivery: DeliveryType; keys: string; contact: string; instructions: string };
export const EMPTY_PAID: PaidValues = { price: "", delivery: "file", keys: "", contact: "", instructions: "" };

export const DELIVERY_LABEL: Record<DeliveryType, string> = {
  file: "קובץ נעול",
  key: "מפתח הפעלה",
  contact: "הפעלה מולי"
};
const OPTIONS: { value: DeliveryType; icon: typeof Lock; text: string }[] = [
  { value: "file", icon: Lock, text: "ההורדה נפתחת רק אחרי התשלום. הכי פשוט, בלי שינוי באפליקציה." },
  { value: "key", icon: KeyRound, text: "כולם מורידים, ורק מי ששילם מקבל מפתח חד-פעמי שפותח את האפליקציה." },
  { value: "contact", icon: MessageCircle, text: "כולם מורידים, ומי ששילם מקבל את פרטי הקשר שלך להפעלה." }
];

export function priceToCents(price: string): number | null {
  const n = Math.round(Number(price) * 100);
  return price.trim() && Number.isFinite(n) && n >= PAYMENTS.minPriceCents && n <= PAYMENTS.maxPriceCents ? n : null;
}

// מחזיר הודעת שגיאה, או null אם הכל תקין. השרת בודק הכל שוב.
export function validatePaid(v: PaidValues): string | null {
  if (priceToCents(v.price) === null) return `המחיר חייב להיות בין ${PAYMENTS.minPriceCents / 100}$ ל-${PAYMENTS.maxPriceCents / 100}$`;
  if (v.delivery === "key" && !v.keys.trim()) return "יש להוסיף לפחות מפתח הפעלה אחד";
  if (v.delivery === "contact" && !v.contact.trim()) return "יש למלא איך הקונה יוצר איתך קשר";
  return null;
}

// שדות המכירה בטופס ההעלאה של אפליקציה בתשלום.
export default function PaidFields({ value, onChange, fee }: { value: PaidValues; onChange: (v: PaidValues) => void; fee: { percent: number; fixedCents: number } }) {
  const set = (patch: Partial<PaidValues>) => onChange({ ...value, ...patch });
  const cents = priceToCents(value.price);
  const split = cents ? splitSale(cents, estimateFeeCents(cents, fee.percent, fee.fixedCents), false) : null;

  return (
    <section className="flex flex-col gap-5 rounded-2xl border border-gold/40 p-5">
      <h2 className="text-lg font-black text-white">פרטי המכירה</h2>
      <div>
        <label htmlFor="paid-price" className="mb-1.5 block text-sm text-gray-400">מחיר בדולרים <span className="text-gold">(חובה)</span></label>
        <div className="flex items-center gap-2" dir="ltr">
          <span className="text-xl font-black text-gold">$</span>
          <input id="paid-price" value={value.price} onChange={(e) => set({ price: e.target.value.replace(/[^\d.]/g, "") })} inputMode="decimal" placeholder="5" className="input-field w-32" />
        </div>
        <p className="mt-1.5 text-xs text-gray-500">
          {split
            ? `מכל מכירה: ${usd(split.siteShareCents)} לאתר, בערך ${usd(split.feeCents)} עמלת תשלום, ו-${usd(split.developerCents)} אליך.`
            : `בין ${PAYMENTS.minPriceCents / 100}$ ל-${PAYMENTS.maxPriceCents / 100}$. מומלץ 3$ ומעלה, כי בעמלת התשלום יש גם סכום קבוע קטן, ובמחיר נמוך היא תופסת אחוז קצת גבוה יותר.`}
        </p>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm text-gray-400">מה הקונה מקבל אחרי התשלום?</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          {OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              aria-pressed={value.delivery === o.value}
              onClick={() => set({ delivery: o.value })}
              className={`flex flex-col gap-1.5 rounded-xl border p-4 text-right transition ${value.delivery === o.value ? "border-gold bg-gold/10" : "border-border bg-surface2 hover:border-gold/40"}`}
            >
              <o.icon className="h-5 w-5 text-gold" />
              <span className="font-bold text-white">{DELIVERY_LABEL[o.value]}</span>
              <span className="text-xs leading-relaxed text-gray-400">{o.text}</span>
            </button>
          ))}
        </div>
      </fieldset>

      {value.delivery === "key" && <LicenseTools keys={value.keys} onKeys={(keys) => set({ keys })} />}
      {value.delivery === "contact" && (
        <div>
          <label htmlFor="paid-contact" className="mb-1.5 block text-sm text-gray-400">איך יוצרים איתך קשר? <span className="text-gold">(חובה)</span></label>
          <input id="paid-contact" value={value.contact} onChange={(e) => set({ contact: e.target.value })} maxLength={500} placeholder="טלפון, מייל או שעות מענה" className="input-field" />
          <p className="mt-1.5 text-xs text-gray-500">רק מי ששילם רואה את זה.</p>
        </div>
      )}
      <div>
        <label htmlFor="paid-instructions" className="mb-1.5 block text-sm text-gray-400">הוראות לקונה אחרי התשלום (לא חובה)</label>
        <textarea id="paid-instructions" value={value.instructions} onChange={(e) => set({ instructions: e.target.value })} maxLength={2000} rows={3} placeholder="למשל: איך מתקינים, איפה מקלידים את המפתח, למי פונים אם יש תקלה" className="input-field" />
      </div>
    </section>
  );
}
