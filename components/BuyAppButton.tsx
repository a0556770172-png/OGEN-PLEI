"use client";
import { useState } from "react";
import { Loader2, ShoppingCart } from "lucide-react";

// כפתור רכישה לאפליקציה בתשלום. הקונה מזין שם מלא וטלפון נייד (דרישת Grow), ואז עובר לדף התשלום המאובטח של הספר.
export default function BuyAppButton({ appId, priceAgorot }: { appId: string; priceAgorot: number }) {
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/store/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appId, fullName, phone })
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok && j.url) {
      window.location.href = j.url;
      return;
    }
    setError(j.error || "שגיאה ביצירת התשלום");
    setBusy(false);
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="btn-primary flex items-center gap-2">
        <ShoppingCart className="h-4 w-4" /> לרכישה - {(priceAgorot / 100).toFixed(2)} ₪
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="card flex w-full max-w-sm flex-col gap-3 p-4">
      <p className="text-sm text-gray-300">
        התשלום מתבצע בדף מאובטח של חברת הסליקה. מספר הכרטיס לא נשמר באתר. הפרטים כאן נשלחים לספק התשלומים בלבד.
      </p>
      <input
        value={fullName}
        onChange={(e) => setFullName(e.target.value)}
        placeholder="שם מלא (לפחות שתי מילים)"
        className="input"
        required
      />
      <input
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        placeholder="טלפון נייד (05X-XXXXXXX)"
        inputMode="tel"
        className="input"
        required
      />
      {error && <p className="text-sm text-red-400">{error}</p>}
      <button type="submit" disabled={busy} className="btn-primary flex items-center justify-center gap-2">
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
        המשך לתשלום - {(priceAgorot / 100).toFixed(2)} ₪
      </button>
    </form>
  );
}
