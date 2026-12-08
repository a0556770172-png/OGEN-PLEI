"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Crown, Heart } from "lucide-react";

type KofiCode = { code?: string; expiresAt?: string; kofiUrl?: string; amountUsd?: number; alreadyProMax?: boolean; error?: string };

// קופסת PRO MAX בפרופיל: קוד תרומה ל-Ko-fi למי שאין לו PRO MAX.
export default function ProMaxBuyBox() {
  const [kofi, setKofi] = useState<KofiCode | null>(null);

  useEffect(() => {
    fetch("/api/pro-max/kofi-code").then((r) => r.json()).then(setKofi).catch(() => {});
  }, []);

  if (!kofi || kofi.alreadyProMax || kofi.error || !kofi.code || !kofi.kofiUrl) return null;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-2 text-lg font-bold text-white">
        <Crown className="h-5 w-5 text-gold" /> PRO MAX
      </div>
      <div className="card flex flex-col gap-3 p-6">
        <p className="text-sm text-gray-400">
          תרומה חד-פעמית של {kofi.amountUsd ?? 5}$ לאתר מעניקה PRO MAX לצמיתות. <Link href="/pro-max" className="text-primary-light hover:underline">לפרטים מלאים</Link>
        </p>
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
      </div>
    </section>
  );
}
