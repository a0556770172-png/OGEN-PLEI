"use client";
import { BUSINESS_RELEASE_CONFIRM, businessReleaseMessage } from "@/lib/business/release";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { usd } from "@/lib/payments/split";
import { PAYMENTS } from "@/lib/constants";
import AgreementEditor from "@/components/business/AgreementEditor";
import { copyText } from "@/lib/business/clipboard";

type Developer = { profileId: string; username: string; phone: string | null; paypalEmail: string | null; method: string; sales: number; gross: number; fees: number; site: number; paidOut: number; balance: number };
type Order = { id: string; status: string; code: string | null; app: string; buyer: string; price: number; paid: number | null; fee: number | null; site: number | null; developer: number | null; at: string };
type Overview = {
  developers: Developer[];
  orders: Order[];
  stuck: { id: string; code: string | null; amount: string | null; currency: string | null; from: string | null; status: string; at: string }[];
  ai: { id: string; app: string; appId: string | null; decision: string; reason: string | null; at: string }[];
  unsold: { id: string; app: string; developer: string; lastSale: string | null; frozen: boolean }[];
  agreements: { id: string; username: string; fullName: string; phone: string | null; version: number; at: string }[];
};
type Settings = { hasKey: boolean; keyHint: string | null; model: string; feePercent: number; feeFixedCents: number; usdIlsRate: number; smsConfigured: boolean };

const ORDER: Record<string, string> = { pending: "ממתין לתשלום", underpaid: "שולם חלקית", paid: "שולם", failed: "נכשל", refunded: "הוחזר" };
const STUCK: Record<string, string> = {
  received: "התקבל ולא טופל", no_code: "בלי קוד", invalid_or_used_code: "קוד PRO MAX לא תקין", too_small_or_wrong_currency: "סכום נמוך או מטבע שגוי",
  app_underpaid: "פחות מהמחיר", app_already: "תשלום כפול, צריך החזר", app_unknown_code: "קוד לא מוכר", app_missing: "ההזמנה לא נמצאה", app_wrong_currency: "לא בדולרים", app_expired: "הקוד פג והמחיר עלה בינתיים"
};
const DECISION: Record<string, string> = { approve: "אישר", reject: "דחה", hold: "העביר אליך" };
const date = (s: string) => new Date(s).toLocaleDateString("he-IL");

export default function BusinessAdminPanel({ released }: { released: boolean }) {
  const [data, setData] = useState<Overview | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");

  const load = useCallback(async (q = "") => {
    const [o, s] = await Promise.all([fetch(`/api/admin/business/overview${q ? `?q=${encodeURIComponent(q)}` : ""}`, { cache: "no-store" }), fetch("/api/admin/business/settings", { cache: "no-store" })]).catch(() => [null, null]);
    if (!o?.ok || !s?.ok) return setError("הטעינה נכשלה, רעננו את הדף");
    setData(await o.json());
    setSettings(await s.json());
  }, []);
  useEffect(() => { load(); }, [load]);

  async function act(path: string, body: unknown) {
    setBusy(true);
    setError("");
    const res = await fetch(`/api/admin/business/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (!res?.ok) setError((await res?.json().catch(() => null))?.error || "הפעולה נכשלה");
    await load(query);
    setBusy(false);
  }
  function askDollars(text: string, initial: number): number | null {
    const v = prompt(text, (initial / 100).toFixed(2));
    if (v === null) return null;
    const n = Math.round(Number(v.replace("$", "")) * 100);
    if (!Number.isFinite(n) || n < 0) { alert("סכום לא תקין"); return null; }
    return n;
  }

  const owed = data?.developers.filter((d) => d.balance > 0) ?? [];
  const total = (k: "gross" | "fees" | "site" | "balance") => (data?.developers ?? []).reduce((s, d) => s + d[k], 0);

  return (
    <div className="flex flex-col gap-8">
      <ReleaseSwitch released={released} />
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {!data ? <Loader2 className="h-6 w-6 animate-spin text-gray-400" /> : (
        <>
          <dl className="card grid grid-cols-2 gap-6 p-6 sm:grid-cols-4">
            {([["מכירות", total("gross")], [`לאתר (${PAYMENTS.siteSharePercent}%)`, total("site")], ["עמלות תשלום", total("fees")], ["חוב למפתחים", total("balance")]] as const).map(([label, v]) => (
              <div key={label}><dt className="text-sm text-gray-400">{label}</dt><dd className="mt-1 text-2xl font-black text-white" dir="ltr">{usd(v)}</dd></div>
            ))}
          </dl>

          <Section title="כמה מגיע לכל מפתח" hint={`הסכום הוא אחרי ${PAYMENTS.siteSharePercent}% ועמלות. מעבירים בסביבות הראשון לחודש. ב-PayPal בחרו שהמקבל משלם את עמלת ההעברה, ואחרי ההעברה סמנו "שולם".`}>
            <Table head={["מפתח", "טלפון", "PayPal", "מכירות", "שולם ע״י קונים", "עמלות", "לאתר", "כבר הועבר", "להעביר עכשיו", ""]} empty="אין עדיין מפתחים במסלול.">
              {data.developers.map((d) => (
                <tr key={d.profileId} className="border-t border-border">
                  <Td strong>{d.username}</Td>
                  <Td>{d.phone ? <a href={`tel:${d.phone}`} dir="ltr" className="hover:text-white">{d.phone}</a> : "—"}</Td>
                  <Td>{d.paypalEmail ? <button dir="ltr" title="העתקה" onClick={() => copyText(d.paypalEmail!)} className="hover:text-white">{d.paypalEmail}</button> : "—"}
                    {d.method === "bank" && <span className="block text-xs text-gold">ביקש העברה בנקאית{settings && (d.balance / 100) * settings.usdIlsRate < PAYMENTS.bankMinIls ? ` (מתחת ל-${PAYMENTS.bankMinIls} ₪)` : ""}</span>}</Td>
                  <Td>{d.sales}</Td><Td money={d.gross} /><Td money={d.fees} /><Td money={d.site} /><Td money={d.paidOut} />
                  <td className="p-3 text-lg font-black text-gold" dir="ltr">{usd(d.balance)}</td>
                  <td className="p-3">{d.balance > 0 && <button disabled={busy} onClick={() => confirm(`כבר העברת ${usd(d.balance)} ל-${d.username}? הסימון רק רושם את זה, ולא מעביר כסף.`) && act("payout", { profileId: d.profileId, amountCents: d.balance })} className="btn-ghost whitespace-nowrap text-xs">סימון כשולם</button>}</td>
                </tr>
              ))}
            </Table>
            {owed.length > 0 && <button onClick={() => copyText(owed.map((d) => `${d.username}\t${d.paypalEmail ?? ""}\t${(d.balance / 100).toFixed(2)}`).join("\n"))} className="btn-ghost self-start text-sm">העתקת רשימת התשלומים</button>}
          </Section>

          {data.stuck.length > 0 && (
            <Section title="תשלומים לבדיקה" hint="כסף שהגיע ל-Ko-fi ולא התחבר לבד. חפשו את ההזמנה המתאימה למטה ואשרו אותה, או החזירו את הכסף ב-PayPal. בסוף סמנו שהתשלום טופל.">
              <Table head={["תאריך", "שם", "סכום", "קוד", "מה הבעיה", ""]} empty="">
                {data.stuck.map((s) => (
                  <tr key={s.id} className="border-t border-border"><Td>{date(s.at)}</Td><Td strong>{s.from ?? "—"}</Td><Td>{s.amount} {s.currency}</Td><Td>{s.code ?? "—"}</Td><Td>{STUCK[s.status] ?? s.status}</Td><td className="p-3"><button disabled={busy} onClick={() => confirm("לסמן שהתשלום הזה טופל? הוא ייעלם מהרשימה.") && act("resolve", { transactionId: s.id })} className="btn-ghost text-xs">טופל</button></td></tr>
                ))}
              </Table>
            </Section>
          )}

          <Section title="הזמנות" hint="העמלה היא הערכה. אם ב-PayPal ירד סכום אחר, תקנו אותו וההפרש ייזקף למפתח.">
            <form onSubmit={(e) => { e.preventDefault(); load(query); }} className="flex gap-2">
              <input value={query} onChange={(e) => setQuery(e.target.value)} dir="ltr" placeholder="APP-XXXX-XXXX" aria-label="חיפוש לפי קוד" className="input-field max-w-xs" />
              <button className="btn-ghost text-sm">חיפוש קוד</button>
            </form>
            <Table head={["תאריך", "אפליקציה", "קונה", "קוד", "סכום", "עמלה", "למפתח", "מצב", ""]} empty="אין עדיין הזמנות.">
              {data.orders.map((o) => (
                <tr key={o.id} className="border-t border-border">
                  <Td>{date(o.at)}</Td><Td strong>{o.app}</Td><Td>{o.buyer}</Td><Td>{o.code ?? "—"}</Td><Td money={o.price} /><Td money={o.fee} /><Td money={o.developer} />
                  <Td>{ORDER[o.status] ?? o.status}{o.status === "underpaid" && o.paid != null && ` (${usd(o.paid)})`}</Td>
                  <td className="whitespace-nowrap p-3">
                    {(o.status === "pending" || o.status === "underpaid") && <button disabled={busy} onClick={() => { const c = askDollars("ראית את התשלום ב-PayPal? כמה דולרים התקבלו בסך הכול?", o.price); if (c !== null) act("confirm", { orderId: o.id, paidCents: c }); }} className="btn-ghost text-xs">אישור ידני</button>}
                    {o.status === "paid" && <>
                      <button disabled={busy} onClick={() => { const c = askDollars("כמה דולרים באמת ירדו כעמלה?", o.fee ?? 0); if (c !== null) act("fee", { orderId: o.id, feeCents: c }); }} className="btn-ghost text-xs">תיקון עמלה</button>{" "}
                      <button disabled={busy} onClick={() => confirm("כבר החזרת את הכסף ב-PayPal? הסימון מוריד את הסכום מהמפתח וחוסם לקונה את הגישה.") && act("refund", { orderId: o.id })} className="btn-ghost text-xs">רישום החזר</button>
                    </>}
                  </td>
                </tr>
              ))}
            </Table>
          </Section>

          {data.unsold.length > 0 && (
            <Section title={`לא נקנו ${PAYMENTS.unsoldAlertDays} יום`} hint="ההחלטה שלך. אפליקציה מוקפאת לא מופיעה בחנות ואי אפשר לקנות אותה, ומי שכבר קנה ממשיך להשתמש. שום דבר לא מוקפא לבד.">
              <Table head={["אפליקציה", "מפתח", "קנייה אחרונה", "מצב", ""]} empty="">
                {data.unsold.map((u) => (
                  <tr key={u.id} className="border-t border-border">
                    <Td strong><a href={`/apps/${u.id}`} className="hover:underline">{u.app}</a></Td><Td>{u.developer}</Td><Td>{u.lastSale ? date(u.lastSale) : "אף פעם"}</Td><Td>{u.frozen ? "מוקפאת" : "למכירה"}</Td>
                    <td className="whitespace-nowrap p-3">
                      {!u.frozen && <><button disabled={busy} onClick={() => confirm(`להקפיא את "${u.app}"? היא תרד מהחנות, והמפתח יקבל התראה.`) && act("unsold", { appId: u.id, action: "freeze" })} className="btn-ghost text-xs">הקפאה</button>{" "}</>}
                      <button disabled={busy} onClick={() => act("unsold", { appId: u.id, action: "keep" })} className="btn-ghost text-xs">{u.frozen ? "החזרה למכירה" : "עוד חודש"}</button>
                    </td>
                  </tr>
                ))}
              </Table>
            </Section>
          )}

          <Section title="החלטות ה-AI">
            <Table head={["תאריך", "אפליקציה", "החלטה", "סיבה"]} empty="ה-AI עוד לא בדק אפליקציות.">
              {data.ai.map((r) => (
                <tr key={r.id} className="border-t border-border"><Td>{date(r.at)}</Td><Td strong>{r.appId ? <a href={`/apps/${r.appId}`} className="hover:underline">{r.app}</a> : r.app}</Td><Td>{DECISION[r.decision]}</Td><Td>{r.reason}</Td></tr>
              ))}
            </Table>
          </Section>

          <Section title="הסכמים חתומים">
            <Table head={["תאריך", "משתמש", "שם מלא", "טלפון", ""]} empty="אף אחד עוד לא חתם.">
              {data.agreements.map((g) => (
                <tr key={g.id} className="border-t border-border"><Td>{date(g.at)}</Td><Td strong>{g.username}</Td><Td>{g.fullName}</Td><Td>{g.phone ? <a href={`tel:${g.phone}`} dir="ltr" className="hover:text-white">{g.phone}</a> : "—"}</Td><td className="p-3"><a href={`/api/admin/business/agreement/${g.id}`} target="_blank" className="text-sm text-primary-light hover:underline">צפייה בהסכם</a></td></tr>
              ))}
            </Table>
          </Section>
        </>
      )}
      <AgreementEditor />
      {settings && <SettingsForm initial={settings} onSaved={load} />}
    </div>
  );
}

function ReleaseSwitch({ released }: { released: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(released);
  const [busy, setBusy] = useState(false);
  async function toggle() {
    if (!confirm(on ? "להסתיר את המסלול העסקי מכל המשתמשים? רק אתה תראה אותו." : BUSINESS_RELEASE_CONFIRM)) return;
    setBusy(true);
    const res = await fetch("/api/admin/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ businessTrackReleased: !on }) }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return alert("השינוי נכשל");
    setOn(!on);
    router.refresh();
    if (!on) alert(businessReleaseMessage(await res.json().catch(() => ({}))));
  }
  return (
    <section className="biz-hero flex flex-col gap-4 rounded-2xl border border-gold/40 p-6 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-black text-white">{on ? <Eye className="h-5 w-5 text-accent" /> : <EyeOff className="h-5 w-5 text-gold" />} {on ? "המסלול פתוח לכולם" : "רק אתה רואה את המסלול"}</h2>
        <p className="mt-1 text-sm text-gray-400">{on ? "כל המשתמשים רואים אפליקציות בתשלום, ומפתחים עם PRO MAX יכולים להצטרף." : "אפשר לבדוק הכול בשקט: ההסברים, ההסכם, ההעלאה והקנייה."} <a href="/business" className="text-primary-light hover:underline">מעבר לדף המסלול</a></p>
      </div>
      <button onClick={toggle} disabled={busy} className={on ? "btn-ghost" : "biz-btn"}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{on ? "הסתרה מהמשתמשים" : "פתיחה לכולם"}</button>
    </section>
  );
}

function SettingsForm({ initial, onSaved }: { initial: Settings; onSaved: () => void }) {
  const [key, setKey] = useState("");
  const [model, setModel] = useState(initial.model);
  const [feePercent, setFeePercent] = useState(String(initial.feePercent));
  const [feeFixed, setFeeFixed] = useState(String(initial.feeFixedCents));
  const [rate, setRate] = useState(String(initial.usdIlsRate));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function send(body: unknown, done: (j: any) => string) {
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/admin/business/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    setMsg(res?.ok ? done(j) : j?.error || "הפעולה נכשלה");
    return !!res?.ok;
  }

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (await send({ openrouterKey: key, model, feePercent, feeFixedCents: feeFixed, usdIlsRate: rate }, () => "ההגדרות נשמרו")) { setKey(""); onSaved(); }
      }}
      className="card flex flex-col gap-4 p-6"
    >
      <h2 className="text-lg font-black text-white">הגדרות</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={`מפתח OpenRouter ${initial.hasKey ? `(שמור ${initial.keyHint})` : "(עוד לא הוגדר - בלעדיו אין בדיקת AI)"}`}><input type="password" autoComplete="off" dir="ltr" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-or-..." className="input-field" /></Field>
        <Field label="מודל ה-AI"><input dir="ltr" value={model} onChange={(e) => setModel(e.target.value)} className="input-field" /></Field>
        <Field label="הערכת עמלת PayPal, באחוזים"><input dir="ltr" inputMode="decimal" value={feePercent} onChange={(e) => setFeePercent(e.target.value)} className="input-field" /></Field>
        <Field label="ועוד סכום קבוע לעסקה, בסנטים"><input dir="ltr" inputMode="numeric" value={feeFixed} onChange={(e) => setFeeFixed(e.target.value)} className="input-field" /></Field>
        <Field label={`שער הדולר בשקלים (רק לבדיקת ${PAYMENTS.bankMinIls} ₪ להעברה בנקאית)`}><input dir="ltr" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className="input-field" /></Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} className="btn-primary text-sm">שמירה</button>
        <button type="button" disabled={busy || !initial.hasKey} onClick={() => send({ action: "test-ai" }, (j) => `צ'אט AI "כשר": ${j.bad.approve ? "אושר (לא טוב!)" : "נדחה"}. לוח זמני היום: ${j.good.approve ? "אושר" : `נדחה (${j.good.reason})`}.`)} className="btn-ghost text-sm disabled:opacity-50">בדיקת ה-AI</button>
        <button type="button" disabled={busy || !initial.smsConfigured} onClick={() => send({ action: "test-report" }, (j) => `נשלח SMS (${j.units} יחידות):\n${j.message}`)} className="btn-ghost text-sm disabled:opacity-50">שליחת סיכום יומי עכשיו</button>
      </div>
      {!initial.smsConfigured && <p className="text-sm text-gold">ה-SMS עוד לא מוגדר. ממלאים את הפרטים בטאב &quot;התראות מהצוות&quot;.</p>}
      <p role="status" className="whitespace-pre-line text-sm text-gray-300">{busy ? "רגע..." : msg}</p>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="flex flex-col gap-1.5 text-sm text-gray-400">{label}{children}</label>;
}
function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return <section className="flex flex-col gap-3"><div><h2 className="text-lg font-black text-white">{title}</h2>{hint && <p className="mt-1 text-sm text-gray-400">{hint}</p>}</div>{children}</section>;
}
function Table({ head, empty, children }: { head: string[]; empty: string; children: React.ReactNode[] }) {
  if (!children.length) return <p className="text-sm text-gray-400">{empty}</p>;
  return (
    <div className="card overflow-x-auto"><table className="w-full text-right text-sm">
      <thead className="text-gray-500"><tr>{head.map((h, i) => <th key={i} className="whitespace-nowrap p-3 font-medium">{h}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table></div>
  );
}
function Td({ children, money, strong }: { children?: React.ReactNode; money?: number | null; strong?: boolean }) {
  return <td className={`p-3 ${strong ? "font-bold text-white" : "text-gray-300"}`}>{money !== undefined ? <span dir="ltr">{usd(money)}</span> : children}</td>;
}
