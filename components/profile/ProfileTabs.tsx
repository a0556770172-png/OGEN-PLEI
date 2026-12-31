"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

export type ProfileTab = { id: string; label: string; icon: ReactNode; content: ReactNode };

// אזורי הפרופיל: תפריט בצד במחשב, שורה נגללת בטלפון. האזור הפתוח נשמר בכתובת (#referrals).
// אזור נטען בפתיחה הראשונה ונשאר טעון, כדי שטקסט שהוקלד בו לא יימחק במעבר.
export default function ProfileTabs({ tabs }: { tabs: ProfileTab[] }) {
  const [active, setActive] = useState(tabs[0].id);
  const [opened, setOpened] = useState<string[]>([tabs[0].id]);
  const navRef = useRef<HTMLDivElement>(null);
  const ids = tabs.map((t) => t.id).join(",");

  function show(id: string) {
    setActive(id);
    setOpened((prev) => (prev.includes(id) ? prev : [...prev, id]));
    // גלילה של שורת התפריט בלבד, בלי להזיז את העמוד
    const nav = navRef.current;
    const btn = nav?.querySelector<HTMLElement>(`#tab-${id}`);
    if (nav && btn) nav.scrollBy({ left: btn.getBoundingClientRect().left + btn.offsetWidth / 2 - nav.getBoundingClientRect().left - nav.clientWidth / 2, behavior: "smooth" });
  }

  useEffect(() => {
    const fromHash = () => {
      const id = window.location.hash.slice(1);
      if (ids.split(",").includes(id)) show(id);
    };
    // קישור פנימי של Next לאותו עמוד לא מפעיל hashchange, ולכן בודקים גם אחרי לחיצה על קישור.
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.('a[href*="#"]')) setTimeout(fromHash, 300);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("hashchange", fromHash);
      document.removeEventListener("click", onClick, true);
    };
  }, [ids]);

  function pick(id: string) {
    show(id);
    window.history.replaceState(window.history.state, "", `#${id}`);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const step = e.key === "ArrowDown" || e.key === "ArrowLeft" ? 1 : e.key === "ArrowUp" || e.key === "ArrowRight" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = tabs[(tabs.findIndex((t) => t.id === active) + step + tabs.length) % tabs.length];
    pick(next.id);
    document.getElementById(`tab-${next.id}`)?.focus({ preventScroll: true });
  }

  return (
    <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-[13rem_minmax(0,1fr)]">
      <div
        ref={navRef}
        role="tablist"
        aria-label="אזורי הפרופיל"
        onKeyDown={onKeyDown}
        className="card flex min-w-0 gap-1 overflow-x-auto p-2 [scrollbar-width:none] md:sticky md:top-24 md:flex-col [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={active === t.id}
            aria-controls={`panel-${t.id}`}
            tabIndex={active === t.id ? 0 : -1}
            onClick={() => pick(t.id)}
            className={`flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-bold transition ${
              active === t.id ? "bg-primary/15 text-primary-light" : "text-gray-400 hover:bg-surface2 hover:text-white"
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>
      <div className="min-w-0">
        {tabs.map((t) => (
          <div key={t.id} id={`panel-${t.id}`} role="tabpanel" aria-labelledby={`tab-${t.id}`} hidden={active !== t.id}>
            {opened.includes(t.id) && <div className="flex flex-col gap-6">{t.content}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}
