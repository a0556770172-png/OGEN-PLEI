"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { m as motion } from "framer-motion";

// באנר פרסום קטן ועגול (באותו עיצוב של באדג' "חדר בריחה" הישן, ראו AdFloatingBadge),
// שמוביל לאתר חיצוני בלשונית חדשה. מוצג לכולם עד תאריך התפוגה ונעלם לבד אחריו
// (בדיוק שבוע מיום ההוספה: 4.12.2026 12:55 שעון ישראל -> 11.12.2026 12:55).
const PROMO_URL = "https://etgarbacheder.com/?src=yaezra05490-ogenplai";
const PROMO_EXPIRES_AT = Date.parse("2026-12-11T12:55:00+02:00");

export default function PromoFloatingBadge() {
  const pathname = usePathname();
  const [show, setShow] = useState(false);

  useEffect(() => {
    const left = PROMO_EXPIRES_AT - Date.now();
    if (left <= 0) return;
    setShow(true);
    // גם מי שמשאיר את הדף פתוח - הבאנר נעלם ברגע התפוגה
    const timer = setTimeout(() => setShow(false), Math.min(left, 2_147_000_000));
    return () => clearTimeout(timer);
  }, []);

  if (!show || pathname.startsWith("/dashboard") || pathname.startsWith("/login") || pathname.startsWith("/banned")) return null;

  return (
    <motion.a
      href={PROMO_URL}
      target="_blank"
      rel="noopener noreferrer"
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      whileHover={{ scale: 1.04 }}
      whileTap={{ scale: 0.95 }}
      className="relative flex max-w-[calc(100vw-7rem)] items-center gap-2 rounded-full border border-gold/40 bg-bg/95 py-2 pl-4 pr-2 shadow-glow backdrop-blur-xl sm:max-w-sm"
      dir="rtl"
    >
      <span className="absolute inset-0 -z-10 animate-ping rounded-full bg-gold/25" style={{ animationDuration: "3s" }} />
      <span className="flex h-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-gold to-primary px-3 text-xs font-extrabold text-[#111]">
        כנסו!
      </span>
      <span className="text-xs font-bold leading-snug text-white">הנרות דולקים, כולם בסלון. והפעם - יש תוכנית</span>
    </motion.a>
  );
}
