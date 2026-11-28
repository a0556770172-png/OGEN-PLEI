"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";

// תיבת טקסט עם כפתור העתקה.
export default function CopyBlock({ text, ltr = false }: { text: string; ltr?: boolean }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // הדפדפן חסם העתקה - אפשר לסמן ולהעתיק ידנית
    }
  }

  return (
    <div className="flex items-start gap-2 rounded-xl border border-border bg-surface2 p-3">
      <pre
        dir={ltr ? "ltr" : "rtl"}
        className={`min-w-0 flex-1 whitespace-pre-wrap break-words text-sm text-gray-300 ${ltr ? "text-left font-mono" : "font-sans"}`}
      >
        {text}
      </pre>
      <button type="button" onClick={copy} aria-label="העתקה" className="shrink-0 text-gray-500 hover:text-white">
        {copied ? <Check className="h-4 w-4 text-primary-light" /> : <Copy className="h-4 w-4" />}
      </button>
    </div>
  );
}
