"use client";
import { useEffect, useState } from "react";
import { Star, Loader2 } from "lucide-react";
import { QUALITY_DOWNLOAD_OPTIONS, QUALITY_MIN_RATINGS, QUALITY_RATING_OPTIONS } from "@/lib/qualityAlertOptions";

interface Alert {
  minRating: number | null;
  minDownloads: number | null;
}

const DEFAULT_ALERT: Alert = { minRating: 4, minDownloads: 50 };

// "עדכנו אותי רק על אפליקציות חדשות שהוכיחו את עצמן" - לפי דירוג ו/או מספר הורדות.
export default function QualityAlertSettings({
  allNewOn,
  onDisableAllNew
}: {
  allNewOn: boolean;
  onDisableAllNew: () => void;
}) {
  const [alert, setAlert] = useState<Alert | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/notifications/quality-alert")
      .then(async (r) => {
        if (!r.ok) throw new Error();
        setAlert((await r.json()).alert);
      })
      .catch(() => setError("לא הצלחנו לטעון את הגדרות הסף"))
      .finally(() => setLoading(false));
  }, []);

  async function save(next: Alert | null) {
    const previous = alert;
    setAlert(next);
    setBusy(true);
    setError("");
    const res = await fetch("/api/notifications/quality-alert", {
      method: next ? "PUT" : "DELETE",
      headers: { "Content-Type": "application/json" },
      body: next ? JSON.stringify(next) : undefined
    }).catch(() => null);
    setBusy(false);
    if (!res || !res.ok) {
      setAlert(previous);
      const json = await res?.json().catch(() => null);
      setError(json?.error || "השמירה נכשלה, נסו שוב");
    }
  }

  // אי אפשר להשאיר את שני התנאים ריקים - האפשרות "בלי" חסומה כשהתנאי השני כבר ריק.
  function update(patch: Partial<Alert>) {
    if (!alert) return;
    save({ ...alert, ...patch });
  }

  const on = !!alert;
  const selectClass = "rounded-lg border border-border bg-surface2 px-2 py-1.5 text-sm text-white";

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => save(on ? null : DEFAULT_ALERT)}
          disabled={busy || loading}
          aria-pressed={on}
          aria-label="התראות רק על אפליקציות חדשות לפי דירוג או הורדות"
          className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? "bg-primary" : "bg-surface2"}`}
        >
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition ${on ? "right-1" : "right-6"}`} />
        </button>
        <span className={`inline-flex items-center gap-1.5 text-sm ${on ? "text-primary-light" : "text-gray-400"}`}>
          <Star className="h-3.5 w-3.5" /> רק אפליקציות חדשות לפי דירוג או הורדות
        </span>
        {(busy || loading) && <Loader2 className="h-4 w-4 animate-spin text-gray-400" />}
      </div>

      {alert && (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface2/50 p-3">
          <p className="text-xs text-gray-500">
            תקבלו התראה על אפליקציה חדשה רק כשהיא מגיעה לאחד מהתנאים שבחרתם (מספיק אחד מהם), פעם אחת לכל אפליקציה.
          </p>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm text-gray-300">
              <span>דירוג של לפחות</span>
              <select
                className={selectClass}
                disabled={busy}
                value={alert.minRating ?? ""}
                onChange={(e) => update({ minRating: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="" disabled={alert.minDownloads === null}>
                  בלי תנאי דירוג
                </option>
                {QUALITY_RATING_OPTIONS.map((v) => (
                  <option key={v} value={v}>
                    {`${v} כוכבים`}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-300">
              <span>או לפחות</span>
              <select
                className={selectClass}
                disabled={busy}
                value={alert.minDownloads ?? ""}
                onChange={(e) => update({ minDownloads: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="" disabled={alert.minRating === null}>
                  בלי תנאי הורדות
                </option>
                {QUALITY_DOWNLOAD_OPTIONS.map((v) => (
                  <option key={v} value={v}>
                    {`${v} הורדות`}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-xs text-gray-500">{`דירוג נחשב רק אחרי ${QUALITY_MIN_RATINGS} מדרגים לפחות.`}</p>
          {allNewOn && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-xs text-gray-300">
              <span>{'"כל אפליקציה חדשה באתר" עדיין פעיל, ולכן תמשיכו לקבל התראה על הכול.'}</span>
              <button type="button" onClick={onDisableAllNew} className="font-bold text-primary-light hover:underline">
                כבו אותו
              </button>
            </div>
          )}
        </div>
      )}

      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
