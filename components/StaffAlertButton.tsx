"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Siren, X, Send, CheckCircle2, AlertTriangle, Clock, User } from "lucide-react";
import {
  STAFF_ALERT_CATEGORIES, STAFF_ALERT_URGENCY, STAFF_ALERT_MAX_CHARS, buildAlertSms, smsPartsFor,
  type StaffAlertCategory, type StaffAlertUrgency, type StaffAlertRow
} from "@/lib/staffAlerts";

// כפתור בולט בראש פאנל הפיקוח: פותח חלון כתיבת התראה שנשלחת מיד ב-SMS למנהל.
export default function StaffAlertButton({ senderName, senderRole }: { senderName: string; senderRole: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-xl bg-gradient-to-l from-red-600 to-orange-500 px-4 py-2 text-sm font-bold text-[#fff] shadow-[0_0_16px_rgba(239,68,68,0.35)] transition hover:opacity-90 sm:self-auto"
      >
        <Siren className="h-4 w-4" />
        התראה דחופה למנהל
      </button>
      {/* דרך portal ל-body: עטיפות העמוד (אנימציית מעבר) שוברות position:fixed וחותכות את החלון */}
      {open && typeof document !== "undefined" &&
        createPortal(<StaffAlertDialog senderName={senderName} senderRole={senderRole} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function StaffAlertDialog({ senderName, senderRole, onClose }: { senderName: string; senderRole: string; onClose: () => void }) {
  const [category, setCategory] = useState<StaffAlertCategory>("bug");
  const [urgency, setUrgency] = useState<StaffAlertUrgency>("high");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ smsStatus: string; smsError: string | null } | null>(null);
  const [history, setHistory] = useState<StaffAlertRow[]>([]);

  const loadHistory = () =>
    fetch("/api/staff-alerts?mine=1", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setHistory((d.alerts ?? []).slice(0, 5)))
      .catch(() => {});

  useEffect(() => {
    loadHistory();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const len = [...message].length;
  const over = len > STAFF_ALERT_MAX_CHARS;
  const preview = buildAlertSms({ senderName, category, urgency, message: message || "..." });
  const parts = smsPartsFor(preview);

  async function submit() {
    setError(null);
    if (len < 3) return setError("כתוב בכמה מילים מה הבעיה");
    if (over) return setError(`עד ${STAFF_ALERT_MAX_CHARS} תווים`);
    setSending(true);
    try {
      const r = await fetch("/api/staff-alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, urgency, message })
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "השליחה נכשלה");
      setDone({ smsStatus: d.smsStatus, smsError: d.smsError });
      setMessage("");
      loadHistory();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm" onClick={onClose}>
      <div className="card flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col gap-3 overflow-y-auto border-red-500/40 p-5" onClick={(e) => e.stopPropagation()} dir="rtl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
              <Siren className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-black text-white">התראה למנהל</h2>
              <p className="text-xs text-gray-400">ההתראה נשלחת מיד ב-SMS לטלפון של המנהל ונשמרת בלוח שלו</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-gray-400 hover:bg-surface2 hover:text-white" aria-label="סגירה">
            <X className="h-5 w-5" />
          </button>
        </div>

        {done ? (
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            {done.smsStatus === "sent" ? (
              <>
                <CheckCircle2 className="h-14 w-14 text-green-400" />
                <p className="text-lg font-bold text-white">ההתראה נשלחה למנהל ב-SMS</p>
              </>
            ) : (
              <>
                <AlertTriangle className="h-14 w-14 text-gold" />
                <p className="text-lg font-bold text-white">ההתראה נשמרה ונשלחה ללוח המנהל</p>
                <p className="text-sm text-gray-400">ה-SMS לא יצא כרגע{done.smsError ? `: ${done.smsError}` : ""}. המנהל יראה את ההתראה באתר.</p>
              </>
            )}
            <div className="flex gap-2">
              <button onClick={() => setDone(null)} className="rounded-xl bg-surface2 px-4 py-2 text-sm font-bold text-gray-300 hover:text-white">התראה נוספת</button>
              <button onClick={onClose} className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-[#fff]">סגירה</button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-surface2 px-3 py-2 text-sm">
              <User className="h-4 w-4 text-gray-400" />
              <span className="text-gray-400">השולח:</span>
              <span className="font-bold text-white">{senderName}</span>
              <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-bold text-primary-light">{senderRole}</span>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-bold text-gray-300">מה סוג הבעיה?</span>
              <select className="input-field" value={category} onChange={(e) => setCategory(e.target.value as StaffAlertCategory)}>
                {Object.entries(STAFF_ALERT_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>

            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-bold text-gray-300">כמה דחוף?</span>
              <div className="grid grid-cols-3 gap-2">
                {(Object.entries(STAFF_ALERT_URGENCY) as [StaffAlertUrgency, string][]).map(([k, v]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setUrgency(k)}
                    className={`rounded-xl border px-3 py-2 text-sm font-bold transition ${
                      urgency === k
                        ? k === "critical" ? "border-red-500 bg-red-500/20 text-red-300" : k === "high" ? "border-orange-400 bg-orange-400/20 text-orange-300" : "border-primary bg-primary/20 text-primary-light"
                        : "border-white/10 bg-surface2 text-gray-400 hover:text-white"
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-bold text-gray-300">מה הבעיה?</span>
              <textarea
                className="input-field min-h-[90px] resize-y"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="לדוגמה: כפתור ההורדה לא עובד באפליקציה X, כבר 20 דקות. ניסיתי לרענן ולא עזר."
                autoFocus
              />
              <span className={`text-xs ${over ? "font-bold text-red-400" : "text-gray-500"}`}>
                {len}/{STAFF_ALERT_MAX_CHARS} תווים · ה-SMS יישלח ב-{parts} {parts === 1 ? "חלק" : "חלקים"} (70 תווים לחלק, יחידה לכל חלק)
              </span>
            </label>

            <details className="rounded-xl border border-white/10 bg-surface2 p-3 text-xs text-gray-400">
              <summary className="cursor-pointer font-bold text-gray-300">איך ה-SMS ייראה אצל המנהל</summary>
              <pre className="mt-2 whitespace-pre-wrap font-sans text-gray-300">{preview}</pre>
            </details>

            {error && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>}

            <button
              onClick={submit}
              disabled={sending || over || len < 3}
              className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-red-600 to-orange-500 px-5 py-3 text-base font-black text-[#fff] transition hover:opacity-90 disabled:opacity-50"
            >
              <Send className="h-5 w-5" /> {sending ? "שולח..." : "שלח עכשיו למנהל"}
            </button>
          </>
        )}

        {history.length > 0 && (
          <div className="flex flex-col gap-2 border-t border-white/10 pt-3">
            <p className="text-xs font-bold text-gray-400">ההתראות האחרונות שלך</p>
            {history.map((h) => (
              <div key={h.id} className="flex flex-col gap-1 rounded-xl bg-surface2 px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-gray-500">
                  <Clock className="h-3 w-3" /> {new Date(h.created_at).toLocaleString("he-IL")}
                  <span>· {STAFF_ALERT_CATEGORIES[h.category] ?? h.category}</span>
                  <span className={h.handled_at ? "font-bold text-green-400" : "text-gold"}>· {h.handled_at ? "טופל" : "ממתין לטיפול"}</span>
                </div>
                <p className="text-gray-300">{h.message}</p>
                {h.admin_note && <p className="text-primary-light">תגובת המנהל: {h.admin_note}</p>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
