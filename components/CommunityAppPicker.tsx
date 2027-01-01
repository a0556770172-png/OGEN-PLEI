"use client";
import { useEffect, useState } from "react";
import { Loader2, Search } from "lucide-react";

type Option = { id: string; name: string; version: string | null; mine: boolean };

// בחירת התוכנה שהועלתה בעקבות בקשת קהילה. ההעלאות של המשתמש עצמו מופיעות ראשונות.
export default function CommunityAppPicker({
  initialQuery,
  busy,
  onPick,
  onSkip,
  onCancel
}: {
  initialQuery: string;
  busy: boolean;
  onPick: (appId: string) => void;
  onSkip?: () => void;
  onCancel: () => void;
}) {
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<Option[] | null>(null);

  useEffect(() => {
    let active = true;
    const t = setTimeout(() => {
      fetch(`/api/community-requests/app-search?q=${encodeURIComponent(query)}&title=${encodeURIComponent(initialQuery)}`)
        .then((r) => (r.ok ? r.json() : { apps: [] }))
        .then((j) => active && setOptions(j.apps ?? []))
        .catch(() => active && setOptions([]));
    }, 300);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [query, initialQuery]);

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-primary/30 bg-surface2 p-3">
      <p className="text-sm font-bold text-white">איזו תוכנה הועלתה בעקבות הבקשה?</p>
      <div className="relative">
        <Search className="pointer-events-none absolute right-3 top-3.5 h-4 w-4 text-gray-500" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="חיפוש לפי שם..." className="input-field !pr-10" />
      </div>
      {options === null ? (
        <Loader2 className="h-4 w-4 animate-spin self-center text-gray-500" />
      ) : options.length === 0 ? (
        <p className="text-xs text-gray-500">לא נמצאה תוכנה מתאימה בחנות. תוכנה שעדיין ממתינה לאישור אפשר לקשר אחרי שתאושר.</p>
      ) : (
        <div className="flex flex-col gap-1">
          {options.map((o) => (
            <button
              key={o.id}
              onClick={() => onPick(o.id)}
              disabled={busy}
              className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-right text-sm text-gray-300 transition hover:bg-primary/15 hover:text-white"
            >
              <span className="truncate">
                {o.name}
                {o.version && <span className="ms-2 text-xs text-gray-500">{o.version}</span>}
              </span>
              {o.mine && <span className="shrink-0 text-[11px] text-accent">העלאה שלך</span>}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-3 text-xs font-bold">
        {onSkip && (
          <button onClick={onSkip} disabled={busy} className="text-primary-light hover:underline">
            סימון כבוצע בלי קישור
          </button>
        )}
        <button onClick={onCancel} className="text-gray-500 hover:text-white">
          ביטול
        </button>
      </div>
    </div>
  );
}
