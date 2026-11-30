"use client";
import { useCallback, useEffect, useState } from "react";
import { Loader2, Monitor, RefreshCw, Smartphone } from "lucide-react";

type Row = { platform: string; version_name: string; total: number; active_30: number; active_7: number; new_7: number };

const PLATFORMS = [
  { key: "android", label: "האפליקציה לאנדרואיד", icon: Smartphone },
  { key: "desktop", label: "התוכנה למחשב", icon: Monitor }
];

export default function InstallsPanel() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setRows(null);
    setError("");
    fetch("/api/admin/installs", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => (j.error ? setError(j.error) : setRows(j.rows)))
      .catch(() => setError("שגיאה בטעינת הנתונים"));
  }, []);

  useEffect(load, [load]);

  if (error) return <div className="card p-6 text-center text-red-400">{error}</div>;
  if (!rows) {
    return (
      <div className="card flex items-center justify-center p-10">
        <Loader2 className="h-5 w-5 animate-spin text-gray-400" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {PLATFORMS.map((p) => {
        const mine = rows
          .filter((r) => r.platform === p.key)
          .sort((a, b) => b.version_name.localeCompare(a.version_name, undefined, { numeric: true }));
        const sum = (field: "total" | "active_30" | "active_7" | "new_7") => mine.reduce((s, r) => s + Number(r[field]), 0);
        const cards = [
          { label: "מותקן כרגע (פעיל ב-30 יום)", value: sum("active_30") },
          { label: "פעילים ב-7 ימים", value: sum("active_7") },
          { label: "התקנות חדשות ב-7 ימים", value: sum("new_7") },
          { label: "סה\"כ התקינו אי פעם", value: sum("total") }
        ];
        return (
          <div key={p.key} className="card flex flex-col gap-3 p-4">
            <h3 className="inline-flex items-center gap-2 text-lg font-bold text-white">
              <p.icon className="h-5 w-5" /> {p.label}
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {cards.map((c) => (
                <div key={c.label} className="flex flex-col gap-1.5 rounded-xl bg-surface2 p-4">
                  <span className="text-xs text-gray-500">{c.label}</span>
                  <span className="text-2xl font-black text-white">{c.value.toLocaleString("he-IL")}</span>
                </div>
              ))}
            </div>
            {mine.length === 0 ? (
              <p className="text-sm text-gray-500">עדיין לא התקבל דיווח.</p>
            ) : (
              <ul className="flex flex-col gap-1 text-sm text-gray-400">
                {mine.map((r) => (
                  <li key={r.version_name}>
                    גרסה {r.version_name}: {Number(r.active_30).toLocaleString("he-IL")} פעילים מתוך{" "}
                    {Number(r.total).toLocaleString("he-IL")}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      <p className="text-xs text-gray-500">
        הספירה מתחילה מגרסה 1.3 של האפליקציה. כל מכשיר מדווח פעם ביום; מכשיר שלא דיווח 30 יום לא נספר כמותקן.
      </p>
      <button
        onClick={load}
        className="inline-flex items-center gap-1.5 self-start rounded-xl bg-surface2 px-4 py-2.5 text-sm font-bold text-gray-400 hover:text-white"
      >
        <RefreshCw className="h-4 w-4" /> רענון
      </button>
    </div>
  );
}
