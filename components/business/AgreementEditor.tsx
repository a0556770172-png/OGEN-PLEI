"use client";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from "lucide-react";
import { AGREEMENT, type Clause } from "@/lib/business/agreement";

const URL = "/api/admin/business/agreement-text";

// עריכת סעיפי ההסכם העסקי. כל שמירה יוצרת גרסה חדשה, ומי שחתם נשאר עם הנוסח שלו.
export default function AgreementEditor() {
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState<number | null>(null);
  const [clauses, setClauses] = useState<Clause[]>([]);
  const [resign, setResign] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!open || version !== null) return;
    fetch(URL, { cache: "no-store" })
      .then(async (res) => {
        const j = await res.json();
        if (!res.ok) throw new Error(j.error);
        setClauses(j.clauses);
        setVersion(j.version);
      })
      .catch(() => setMsg("טעינת ההסכם נכשלה, רעננו את הדף"));
  }, [open, version]);

  function change(next: Clause[]) {
    setClauses(next);
    setDirty(true);
    setMsg("");
  }
  const edit = (i: number, patch: Partial<Clause>) => change(clauses.map((c, k) => (k === i ? { ...c, ...patch } : c)));
  function move(i: number, by: number) {
    const next = [...clauses];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    change(next);
  }

  async function save() {
    if (!confirm(resign ? "לשמור, ולדרוש מכל מי שכבר חתם לחתום מחדש? עד החתימה הוא לא יוכל להעלות אפליקציות או לשנות מחירים." : "לשמור את הנוסח החדש? הוא יחול על מי שיחתום מעכשיו.")) return;
    setBusy(true);
    setMsg("");
    const res = await fetch(URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ baseVersion: version, clauses, requiresResign: resign }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res?.ok) return setMsg(j?.error || "השמירה נכשלה");
    setVersion(j.version);
    setClauses(j.clauses);
    setDirty(false);
    setResign(false);
    setMsg("ההסכם נשמר");
  }

  return (
    <section className="card flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-white">עריכת ההסכם</h2>
          <p className="mt-1 text-sm text-gray-400">שינוי, הוספה, מחיקה וסידור של סעיפים. מי שכבר חתם נשאר עם הנוסח שעליו חתם.</p>
        </div>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="btn-ghost text-sm">{open ? "סגירה" : "עריכת הסעיפים"}</button>
      </div>
      {open && version === null && !msg && <Loader2 className="h-5 w-5 animate-spin text-gray-400" />}
      {open && version !== null && (
        <>
          <ol className="flex flex-col gap-4">
            {clauses.map((c, i) => (
              <li key={c.id} className="flex flex-col gap-2 rounded-xl border border-border bg-surface2 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="me-auto w-6 shrink-0 sm:me-0 font-black text-gold">{i + 1}.</span>
                  <input value={c.title} onChange={(e) => edit(i, { title: e.target.value })} maxLength={150} aria-label={`כותרת סעיף ${i + 1}`} placeholder="כותרת הסעיף" className="input-field order-last w-full font-bold sm:order-none sm:w-auto sm:min-w-0 sm:flex-1" />
                  <IconButton label={`העלאת סעיף ${i + 1}`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></IconButton>
                  <IconButton label={`הורדת סעיף ${i + 1}`} disabled={i === clauses.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></IconButton>
                  <IconButton label={`מחיקת סעיף ${i + 1}`} disabled={clauses.length === 1} onClick={() => confirm(`למחוק את סעיף ${i + 1}?`) && change(clauses.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></IconButton>
                </div>
                <textarea value={c.text} onChange={(e) => edit(i, { text: e.target.value })} maxLength={5000} rows={4} aria-label={`נוסח סעיף ${i + 1}`} placeholder="נוסח הסעיף" className="input-field text-sm leading-relaxed" />
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => change([...clauses, { id: `c-${Date.now().toString(36)}`, title: "", text: "" }])} className="btn-ghost text-sm"><Plus className="h-4 w-4" /> סעיף חדש</button>
            <button type="button" onClick={() => confirm("לטעון את הנוסח המקורי? השינויים שלך יוחלפו, אבל רק אחרי שתשמור.") && change(AGREEMENT)} className="btn-ghost text-sm">חזרה לנוסח המקורי</button>
          </div>
          <label className="flex items-start gap-2 text-sm text-gray-300">
            <input type="checkbox" checked={resign} onChange={(e) => setResign(e.target.checked)} className="mt-0.5 h-4 w-4 accent-primary" />
            לדרוש מכל מי שכבר חתם לחתום מחדש
          </label>
          <button type="button" onClick={save} disabled={busy || !dirty} className="btn-primary self-start text-sm disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />} שמירת ההסכם</button>
        </>
      )}
      <p role="status" className="text-sm text-gray-300">{msg || (dirty ? "יש שינויים שעוד לא נשמרו" : "")}</p>
    </section>
  );
}

function IconButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick} className="shrink-0 rounded-lg p-2 text-gray-400 hover:bg-surface hover:text-white disabled:opacity-30">{children}</button>;
}
