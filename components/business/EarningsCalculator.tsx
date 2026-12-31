"use client";
import { useState } from "react";
import { estimateFeeCents, splitSale, usd } from "@/lib/payments/split";
import { PAYMENTS } from "@/lib/constants";

export default function EarningsCalculator({ feePercent, feeFixedCents }: { feePercent: number; feeFixedCents: number }) {
  const [price, setPrice] = useState(5);
  const [sales, setSales] = useState(50);
  const cents = Math.round(price * 100);
  const s = splitSale(cents, estimateFeeCents(cents, feePercent, feeFixedCents), false);
  return (
    <div className="card flex flex-col gap-5 p-6">
      <h2 className="text-xl font-black text-white">כמה אפשר להרוויח?</h2>
      <label className="flex flex-col gap-2 text-sm text-gray-400">
        <span>מחיר האפליקציה: <b className="text-white" dir="ltr">{usd(cents)}</b></span>
        <input type="range" min={PAYMENTS.minPriceCents / 100} max={50} step={1} value={price} onChange={(e) => setPrice(Number(e.target.value))} className="accent-gold" />
      </label>
      <label className="flex flex-col gap-2 text-sm text-gray-400">
        <span>מכירות בחודש: <b className="text-white">{sales}</b></span>
        <input type="range" min={1} max={500} value={sales} onChange={(e) => setSales(Number(e.target.value))} className="accent-gold" />
      </label>
      <div className="border-t border-border pt-4">
        <p className="text-sm text-gray-400">אליך בחודש, בערך</p>
        <p className="text-4xl font-black text-gold" dir="ltr">{usd(s.developerCents * sales)}</p>
        <p className="mt-2 text-xs text-gray-500">
          מכל מכירה: {usd(s.siteShareCents)} לאתר ({PAYMENTS.siteSharePercent}%), בערך {usd(s.feeCents)} עמלת תשלום, ו-{usd(s.developerCents)} אליך. זו דוגמה, לא התחייבות להכנסה.
        </p>
      </div>
    </div>
  );
}
