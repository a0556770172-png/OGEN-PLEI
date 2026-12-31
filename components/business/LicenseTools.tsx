"use client";
import { useState } from "react";
import { Check, Copy, Download, KeyRound, Loader2 } from "lucide-react";
import { AGENT_PROMPT, generateKeys, hashesFile } from "@/lib/business/license";
import { copyText } from "@/lib/business/clipboard";

function saveFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// יצירת מפתחות בדפדפן + קובץ ה-hash להטמעה + ההנחיה המוכנה לסוכן ה-AI של המפתח.
export default function LicenseTools({ keys, onKeys }: { keys: string; onKeys: (v: string) => void }) {
  const [count, setCount] = useState(100);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const list = [...new Set(keys.split(/\r?\n/).map((k) => k.trim()).filter(Boolean))];

  async function downloadHashes() {
    setBusy(true);
    try {
      saveFile("license_hashes.json", await hashesFile(list), "application/json");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-gold/30 bg-gold/5 p-4">
      <p className="text-sm leading-relaxed text-gray-300">
        האפליקציה תבקש מפתח בפתיחה הראשונה. אתם מעלים לכאן רשימה של מפתחות, והאתר נותן לכל קונה מפתח אחד אחרי שהתשלום נקלט. מפתח שנמסר לא נמסר שוב.
      </p>
      <ol className="flex list-decimal flex-col gap-4 ps-5 text-sm text-gray-300">
        <li>
          <span className="font-bold text-white">צרו מפתחות</span>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input type="number" min={1} max={2000} value={count} onChange={(e) => setCount(Math.min(2000, Math.max(1, Number(e.target.value) || 1)))} className="input-field w-28" aria-label="כמה מפתחות" />
            <button type="button" onClick={() => onKeys([...list, ...generateKeys(count)].join("\n"))} className="btn-primary text-sm"><KeyRound className="h-4 w-4" /> יצירת מפתחות</button>
          </div>
          <textarea value={keys} onChange={(e) => onKeys(e.target.value)} dir="ltr" rows={5} placeholder={"OGK-XXXXX-XXXXX-XXXXX\nמפתח אחד בכל שורה"} className="input-field mt-2 font-mono text-xs" aria-label="רשימת המפתחות" />
          <p className="mt-1 text-xs text-gray-500">{list.length} מפתחות. אפשר גם להדביק מפתחות שיצרתם בעצמכם.</p>
        </li>
        <li>
          <span className="font-bold text-white">הורידו את הקבצים</span>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={!list.length || busy} onClick={downloadHashes} className="btn-ghost text-sm disabled:opacity-50">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} license_hashes.json לאפליקציה
            </button>
            <button type="button" disabled={!list.length} onClick={() => saveFile("my-keys.txt", list.join("\n"), "text/plain")} className="btn-ghost text-sm disabled:opacity-50">
              <Download className="h-4 w-4" /> גיבוי המפתחות אצלכם
            </button>
          </div>
          <p className="mt-1 text-xs text-gray-500">באפליקציה מטמיעים רק את קובץ ה-hashes. אם מוסיפים מפתחות אחר כך, צריך גם גרסה חדשה עם הקובץ המעודכן.</p>
        </li>
        <li>
          <span className="font-bold text-white">תנו את ההנחיה הזו לסוכן ה-AI שלכם, יחד עם הקובץ</span>
          <details className="mt-2 rounded-xl border border-border bg-surface2 p-3">
            <summary className="cursor-pointer text-xs text-gray-400">הצגת ההנחיה המלאה</summary>
            <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap text-xs leading-relaxed text-gray-300">{AGENT_PROMPT}</pre>
          </details>
          <button
            type="button"
            onClick={async () => {
              if (await copyText(AGENT_PROMPT)) {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }
            }}
            className="btn-ghost mt-2 text-sm"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "הועתק" : "העתקת ההנחיה"}
          </button>
        </li>
      </ol>
      <p className="text-xs leading-relaxed text-gray-500">
        חשוב לדעת: הבדיקה נעשית בתוך האפליקציה, בלי אינטרנט. לכן אי אפשר למנוע לגמרי מקונה להעביר את המפתח שלו לאחר.
      </p>
    </div>
  );
}
