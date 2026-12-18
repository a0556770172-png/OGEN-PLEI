"use client";
import { useEffect, useState } from "react";
import { Siren, CheckCircle2, RotateCcw, Smartphone, Clock } from "lucide-react";
import { STAFF_ALERT_CATEGORIES, STAFF_ALERT_URGENCY, type StaffAlertRow } from "@/lib/staffAlerts";

const SMS_LABEL: Record<string, { label: string; cls: string }> = {
  sent: { label: "SMS נשלח", cls: "bg-green-500/15 text-green-400" },
  failed: { label: "SMS נכשל", cls: "bg-red-500/15 text-red-400" },
  skipped: { label: "SMS לא הוגדר", cls: "bg-gray-500/15 text-gray-400" },
  pending: { label: "בשליחה", cls: "bg-gold/15 text-gold" }
};

// לוח המנהל: כל ההתראות שצוות הפיקוח שלח, מצב ה-SMS, ויתרת היחידות בימות המשיח.
export default function StaffAlertsAdminPanel() {
  const [alerts, setAlerts] = useState<StaffAlertRow[] | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [smsReady, setSmsReady] = useState(true);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = () =>
    fetch("/api/staff-alerts", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        setAlerts(d.alerts ?? []);
        setBalance(d.balance ?? null);
        setSmsReady(!!d.smsReady);
      })
      .catch(() => setAlerts([]));

  useEffect(() => {
    load();
  }, []);

  async function mark(id: string, handled: boolean) {
    await fetch(`/api/staff-alerts/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ handled, note: notes[id] })
    });
    load();
  }

  if (!alerts) return <div className="card p-8 text-center text-gray-500">טוען...</div>;
  const open = alerts.filter((a) => !a.handled_at).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="card flex flex-wrap items-center gap-4 p-4 text-sm">
        <span className="flex items-center gap-2 font-bold text-white"><Siren className="h-5 w-5 text-red-400" /> {open} התראות פתוחות</span>
        <span className="flex items-center gap-2 text-gray-400">
          <Smartphone className="h-4 w-4" />
          {smsReady ? <>יתרת SMS בימות המשיח: <b className={balance !== null && balance < 1 ? "text-red-400" : "text-white"}>{balance ?? "לא ידוע"}</b> יחידות</> : <span className="text-gold">שליחת SMS עוד לא הוגדרה בשרת</span>}
        </span>
      </div>

      {alerts.length === 0 && <div className="card p-8 text-center text-gray-500">עוד לא נשלחו התראות מהצוות.</div>}

      {alerts.map((a) => {
        const sms = SMS_LABEL[a.sms_status] ?? SMS_LABEL.pending;
        return (
          <div key={a.id} className={`card flex flex-col gap-3 p-5 ${a.handled_at ? "opacity-60" : a.urgency === "critical" ? "border-red-500/50" : ""}`}>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-base font-bold text-white">{a.sender?.username ?? "חבר צוות"}</span>
              <span className={`rounded-full px-2.5 py-1 font-bold ${a.urgency === "critical" ? "bg-red-500/20 text-red-300" : a.urgency === "high" ? "bg-orange-400/20 text-orange-300" : "bg-primary/15 text-primary-light"}`}>
                {STAFF_ALERT_URGENCY[a.urgency]}
              </span>
              <span className="rounded-full bg-surface2 px-2.5 py-1 text-gray-300">{STAFF_ALERT_CATEGORIES[a.category] ?? a.category}</span>
              <span className={`rounded-full px-2.5 py-1 font-bold ${sms.cls}`} title={a.sms_error ?? ""}>{sms.label}</span>
              <span className="flex items-center gap-1 text-gray-500"><Clock className="h-3 w-3" /> {new Date(a.created_at).toLocaleString("he-IL")}</span>
            </div>
            <p className="whitespace-pre-wrap rounded-xl border border-white/10 bg-surface2 p-3 text-sm text-gray-200">{a.message}</p>
            {a.sms_error && a.sms_status !== "sent" && <p className="text-xs text-gray-500">סיבת אי-שליחת ה-SMS: {a.sms_error}</p>}
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                className="input-field flex-1"
                placeholder="הערה לשולח (אופציונלי) - למשל: טופל, תודה"
                value={notes[a.id] ?? a.admin_note ?? ""}
                onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })}
              />
              {a.handled_at ? (
                <button onClick={() => mark(a.id, false)} className="flex items-center justify-center gap-1.5 rounded-xl bg-surface2 px-4 py-2 text-sm font-bold text-gray-300 hover:text-white">
                  <RotateCcw className="h-4 w-4" /> החזר לפתוחה
                </button>
              ) : (
                <button onClick={() => mark(a.id, true)} className="flex items-center justify-center gap-1.5 rounded-xl bg-green-600 px-4 py-2 text-sm font-bold text-[#fff] hover:bg-green-500">
                  <CheckCircle2 className="h-4 w-4" /> סמן כטופל
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
