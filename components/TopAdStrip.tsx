"use client";

import { useEffect, useRef } from "react";

// פס מודעה עליון (סלוט header) של easy-click. הסקריפט נטען בצד הלקוח בלבד, ולכן הרכיב
// מוגדר כ-client component. מסומן תמיד במילה "מודעה" כדי שלא ייראה כחלק מהאתר.
const AD_SCRIPT_SRC = "https://easy-click.online/wp-content/plugins/easy-click/ads.js?ref=134&slot=header";

export default function TopAdStrip() {
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    box.innerHTML = "";
    const script = document.createElement("script");
    script.src = AD_SCRIPT_SRC;
    script.async = true;
    box.appendChild(script);
    return () => {
      box.innerHTML = "";
    };
  }, []);

  return (
    <section aria-label="מודעה" className="w-full">
      <div className="mb-1 text-[11px] text-gray-500">מודעה</div>
      <div
        ref={boxRef}
        className="flex w-full justify-center overflow-hidden rounded-xl border border-border/60 bg-surface p-2"
      />
    </section>
  );
}
