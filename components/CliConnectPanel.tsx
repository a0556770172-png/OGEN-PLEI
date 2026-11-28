"use client";
import { useEffect, useState } from "react";
import { Laptop, Loader2, ShieldAlert, CheckCircle2, X } from "lucide-react";

interface Device {
  id: string;
  name: string;
  created_at: string;
  last_used_at: string | null;
  expires_at: string;
}

const date = (value: string) => new Date(value).toLocaleDateString("he-IL");

async function send(url: string, method: string, body: unknown) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "הפעולה נכשלה, נסו שוב");
  return json;
}

// אישור מחשב חדש (הקלדת הקוד שהכלי הציג) ורשימת המחשבים המחוברים.
export default function CliConnectPanel() {
  const [code, setCode] = useState("");
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [devices, setDevices] = useState<Device[]>([]);

  function loadDevices() {
    fetch("/api/cli/tokens")
      .then((r) => r.json())
      .then((j) => setDevices(j.tokens ?? []))
      .catch(() => {});
  }
  useEffect(loadDevices, []);

  // אחרי אישור, הכלי אוסף את החיבור תוך כמה שניות - מרעננים את הרשימה.
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(loadDevices, 7000);
    return () => clearTimeout(t);
  }, [done]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const lookup = (e: React.FormEvent) => {
    e.preventDefault();
    setDone("");
    run(async () => {
      const json = await send("/api/cli/auth/approve", "POST", { code, action: "lookup" });
      setDeviceName(json.deviceName);
    });
  };

  const decide = (action: "approve" | "deny") =>
    run(async () => {
      await send("/api/cli/auth/approve", "POST", { code, action });
      setDeviceName(null);
      setCode("");
      setDone(action === "approve" ? "המחשב אושר. אפשר לחזור לחלון שממנו התחלתם." : "הבקשה נדחתה.");
    });

  const disconnect = (id: string) =>
    run(async () => {
      await send("/api/cli/tokens", "DELETE", { id });
      loadDevices();
    });

  return (
    <>
      <section className="card flex flex-col gap-3 p-6">
        <h2 className="text-lg font-bold text-white">חיבור מחשב</h2>
        {deviceName === null ? (
          <form onSubmit={lookup} className="flex flex-col gap-2">
            <label htmlFor="cli-code" className="text-sm text-gray-400">
              הקלידו את הקוד שכלי ההעלאה מציג במחשב שלכם:
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="cli-code"
                dir="ltr"
                autoComplete="off"
                maxLength={12}
                placeholder="ABCD-EFGH"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                className="w-44 rounded-xl border border-border bg-surface2 px-3 py-2 text-center font-mono text-lg tracking-widest text-white"
              />
              <button type="submit" disabled={busy || !code.trim()} className="btn-primary">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} המשך
              </button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-gray-300">
              המחשב <b className="text-white">{deviceName}</b> מבקש להעלות אפליקציות ולעדכן גרסאות בחשבון שלכם.
            </p>
            <div className="flex gap-2 rounded-xl border border-gold/40 bg-gold/10 p-3 text-xs text-gray-300">
              <ShieldAlert className="h-4 w-4 shrink-0 text-gold" />
              <span>אשרו רק אם אתם הפעלתם עכשיו את ההתחברות במחשב שלכם. אם מישהו שלח לכם קוד וביקש שתאשרו - דחו.</span>
            </div>
            <div className="flex gap-2">
              <button onClick={() => decide("approve")} disabled={busy} className="btn-primary">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} אישור
              </button>
              <button
                onClick={() => decide("deny")}
                disabled={busy}
                className="rounded-xl border border-border bg-surface2 px-4 py-2 text-sm font-bold text-gray-300 hover:text-white"
              >
                דחייה
              </button>
            </div>
          </div>
        )}
        {done && (
          <p className="inline-flex items-center gap-1.5 text-sm text-primary-light">
            <CheckCircle2 className="h-4 w-4" /> {done}
          </p>
        )}
        {error && <p className="text-sm text-red-400">{error}</p>}
      </section>

      {devices.length > 0 && (
        <section className="card flex flex-col gap-2 p-6">
          <h2 className="text-lg font-bold text-white">מחשבים מחוברים</h2>
          {devices.map((d) => (
            <div key={d.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface2/50 px-3 py-2 text-sm">
              <span className="flex min-w-0 items-center gap-2 text-gray-300">
                <Laptop className="h-4 w-4 shrink-0 text-primary-light" />
                <span className="min-w-0">
                  <span className="block truncate">{d.name}</span>
                  <span className="block text-xs text-gray-500">
                    {`חובר ב-${date(d.created_at)} · ${d.last_used_at ? `שימוש אחרון ${date(d.last_used_at)}` : "עוד לא נעשה שימוש"} · בתוקף עד ${date(d.expires_at)}`}
                  </span>
                </span>
              </span>
              <button
                onClick={() => disconnect(d.id)}
                disabled={busy}
                className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-gray-500 hover:text-red-400"
              >
                <X className="h-4 w-4" /> ניתוק
              </button>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
