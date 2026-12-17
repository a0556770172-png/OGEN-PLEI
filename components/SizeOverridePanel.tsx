"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { useShowMore } from "@/lib/useShowMore";
import { useRouter } from "next/navigation";
import { Search, Loader2, HardDrive, X, Infinity as InfinityIcon } from "lucide-react";
import type { Profile } from "@/types/database";
import { planFor, planName } from "@/lib/constants";

// טאב "הרשאות גודל" - מנהל בפועל וגם צוות פיקוח יכולים לתת למשתמש ספציפי הרשאה חד-פעמית
// להעלות אפליקציה/תוכנה אחת בגודל חריג (מעבר למכסה הרגילה - 30MB בחשבון רגיל, 100MB ב-PRO).
// צוות פיקוח מוגבל לתקרה של 1GB (1024MB) - מנהל בפועל ללא הגבלה (נאכף גם בשרת ב-
// app/api/admin/users/[id]/route.ts, זה כאן רק כדי לתת פידבק מיידי בטופס עצמו).
// ברגע שהמשתמש בפועל מנצל את זה (מעלה קובץ שחורג מהמכסה הרגילה שלו), ההרשאה מתבטלת
// אוטומטית לבד - ראו app/api/apps/finalize/route.ts, app/api/apps/upload-init/route.ts
// ו-app/api/suggestions/route.ts.
export default function SizeOverridePanel({ profiles, isAdmin = true, selfId }: { profiles: Profile[]; isAdmin?: boolean; selfId?: string }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const staffCapMb = 1024;

  const deferredQuery = useDeferredValue(query);
  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const list = q
      ? profiles.filter((p) => p.username.toLowerCase().includes(q) || (p.email ?? "").toLowerCase().includes(q))
      : profiles;
    return [...list].sort((a, b) => a.username.localeCompare(b.username, "he"));
  }, [profiles, deferredQuery]);
  const { visible, button: showMoreButton } = useShowMore(filtered, 100, deferredQuery);

  async function setOverride(id: string, username: string) {
    // לעצמך (מנהל או פיקוח) אפשר לתת חריגה של עד 1GB; מנהל בפועל לאחרים - ללא הגבלה.
    const capMb = !isAdmin || id === selfId ? staffCapMb : Infinity;
    const input = window.prompt(
      `כמה מגה-בייט לאשר ל"${username}" להעלות בפעם הבאה (חד-פעמי בלבד)?\nלדוגמה: 300 או 500` +
        (capMb === Infinity ? "" : `\n(${id === selfId ? "הרשאה לעצמך" : "צוות פיקוח"} מוגבלת עד ${staffCapMb}MB - 1GB)`)
    );
    if (input === null) return;
    const mb = Number(input.trim());
    if (!Number.isFinite(mb) || mb <= 0) {
      alert("יש להזין מספר תקין");
      return;
    }
    if (mb > capMb) {
      alert(id === selfId ? `הרשאת חריגה לעצמך מוגבלת עד ${staffCapMb}MB (1GB)` : `צוות פיקוח יכול לאשר עד ${staffCapMb}MB (1GB) בלבד - מעל זה נדרש אישור מנהל בפועל`);
      return;
    }
    setBusyId(id);
    const res = await fetch(`/api/admin/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set_size_override", sizeOverrideMb: Math.round(mb) })
    });
    setBusyId(null);
    if (res.ok) router.refresh();
    else {
      const j = await res.json().catch(() => ({}));
      alert(j.error || "שגיאה במתן ההרשאה");
    }
  }

  async function clearOverride(id: string, username: string) {
    const ok = window.confirm(`לבטל את הרשאת הגודל החריגה של "${username}"?`);
    if (!ok) return;
    setBusyId(id);
    const res = await fetch(`/api/admin/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "clear_size_override" })
    });
    setBusyId(null);
    if (res.ok) router.refresh();
    else {
      const j = await res.json().catch(() => ({}));
      alert(j.error || "שגיאה בביטול ההרשאה");
    }
  }

  // הרשאה זמנית (מוגבלת בשעות) - העלאה ציבורית (הצעת אפליקציה) ללא הגבלת גודל בכלל, למספר
  // שעות שהמנהל בוחר. מנהל בפועל בלבד (לא צוות פיקוח) - ראו app/api/admin/users/[id]/route.ts.
  async function setUnlimitedPublicUpload(id: string, username: string) {
    const input = window.prompt(`לכמה שעות לאשר ל"${username}" להעלות הצעת אפליקציה ציבורית ללא הגבלת גודל בכלל?\nלדוגמה: 24`);
    if (input === null) return;
    const h = Number(input.trim());
    if (!Number.isFinite(h) || h <= 0 || h > 720) {
      alert("יש להזין מספר שעות תקין (עד 720, כלומר חודש)");
      return;
    }
    setBusyId(id);
    const res = await fetch(`/api/admin/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set_unlimited_public_upload", hours: h })
    });
    setBusyId(null);
    if (res.ok) router.refresh();
    else {
      const j = await res.json().catch(() => ({}));
      alert(j.error || "שגיאה במתן ההרשאה");
    }
  }

  async function clearUnlimitedPublicUpload(id: string, username: string) {
    const ok = window.confirm(`לבטל את ההרשאה להעלאה ציבורית ללא הגבלה של "${username}"?`);
    if (!ok) return;
    setBusyId(id);
    const res = await fetch(`/api/admin/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "clear_unlimited_public_upload" })
    });
    setBusyId(null);
    if (res.ok) router.refresh();
    else {
      const j = await res.json().catch(() => ({}));
      alert(j.error || "שגיאה בביטול ההרשאה");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="card p-4">
        <p className="text-sm text-gray-400">
          כאן ניתן לאשר למשתמש ספציפי להעלות <b className="text-white">אפליקציה או תוכנה אחת בלבד</b> בגודל חריג
          (מעבר למכסה הרגילה שלו - 30MB בחשבון רגיל, 100MB בחשבון PRO, או 200MB בהצעת אפליקציה
          ציבורית). ברגע שהמשתמש בפועל מעלה קובץ שחורג מהמכסה הרגילה שלו - בין אם בהעלאה
          פרטית מהדשבורד ובין אם בהצעת אפליקציה ציבורית - ההרשאה מתבטלת אוטומטית ולא ניתן
          לנצל אותה שוב בלי אישור חדש. אם הוא מעלה בינתיים קובץ בתוך המכסה הרגילה, ההרשאה
          נשארת שמורה.
        </p>
        <p className="mt-2 text-sm text-gray-400">
          <b className="text-white">גם לעצמך:</b> אפשר לתת לעצמך הרשאת חריגה של עד 1024MB (1GB) - חפשו את השם שלכם ברשימה ולחצו
          "מתן הרשאה". היא חד-פעמית כמו כל הרשאה, ותקפה גם כשמעלים גרסה חדשה לאפליקציה של מישהו אחר.
        </p>
        {!isAdmin && (
          <p className="mt-2 text-sm font-bold text-gold">כצוות פיקוח, אתה יכול לאשר עד 1024MB (1GB) בלבד - מעל זה נדרש אישור מנהל בפועל.</p>
        )}
        {isAdmin && (
          <p className="mt-2 text-sm text-gray-400">
            בנוסף, כמנהל בפועל אתה יכול לאשר למשתמש ספציפי <b className="text-white">העלאת הצעת אפליקציה ציבורית ללא הגבלת גודל בכלל</b>,
            למספר שעות שתבחר - זו הרשאה זמנית (לא חד-פעמית) שתקפה לכל ההעלאות הציבוריות שלו עד שהזמן פג, ולא רלוונטית להעלאה
            הפרטית מהדשבורד.
          </p>
        )}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="חיפוש משתמש לפי שם או אימייל..."
          className="input w-full pe-10"
        />
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-right text-xs text-gray-500">
              <th className="px-4 py-3">משתמש</th>
              <th className="px-4 py-3">תוכנית</th>
              <th className="px-4 py-3">הרשאת גודל פעילה</th>
              {isAdmin && <th className="px-4 py-3">העלאה ציבורית ללא הגבלה</th>}
              <th className="px-4 py-3">פעולות</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((p) => (
              <tr key={p.id} className="border-b border-border/50 last:border-0 hover:bg-surface2/50">
                <td className="px-4 py-3">
                  <div className="font-bold text-white">{p.username}{p.id === selfId && <span className="ms-1.5 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary-light">אתה</span>}</div>
                  <div className="text-xs text-gray-500">{p.email}</div>
                </td>
                <td className="px-4 py-3 text-xs text-gray-400">{`${planName(p)} (${planFor(p).maxFileMb}MB)`}</td>
                <td className="px-4 py-3">
                  {p.size_override_mb ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-gold/15 px-2.5 py-1 text-xs font-bold text-gold">
                      <HardDrive className="h-3 w-3" /> עד {p.size_override_mb}MB (חד-פעמי)
                    </span>
                  ) : (
                    <span className="text-xs text-gray-600">אין</span>
                  )}
                </td>
                {isAdmin && (
                  <td className="px-4 py-3">
                    {p.unlimited_public_upload_until && new Date(p.unlimited_public_upload_until).getTime() > Date.now() ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2.5 py-1 text-xs font-bold text-accent">
                        <InfinityIcon className="h-3 w-3" /> עד {new Date(p.unlimited_public_upload_until).toLocaleString("he-IL")}
                      </span>
                    ) : (
                      <span className="text-xs text-gray-600">אין</span>
                    )}
                  </td>
                )}
                <td className="px-4 py-3">
                  {busyId === p.id ? (
                    <Loader2 className="h-4 w-4 animate-spin text-gray-400" />
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button onClick={() => setOverride(p.id, p.username)} className="btn-ghost text-xs">
                        <HardDrive className="h-3.5 w-3.5" /> {p.size_override_mb ? "עדכון" : "מתן הרשאה"}
                      </button>
                      {p.size_override_mb && (
                        <button onClick={() => clearOverride(p.id, p.username)} title="ביטול ההרשאה" className="rounded-lg p-1.5 text-red-400 hover:bg-red-500/10">
                          <X className="h-4 w-4" />
                        </button>
                      )}
                      {isAdmin && (
                        <>
                          <button onClick={() => setUnlimitedPublicUpload(p.id, p.username)} className="btn-ghost text-xs">
                            <InfinityIcon className="h-3.5 w-3.5" />
                            {p.unlimited_public_upload_until && new Date(p.unlimited_public_upload_until).getTime() > Date.now() ? "עדכון" : "העלאה ציבורית ללא הגבלה"}
                          </button>
                          {p.unlimited_public_upload_until && new Date(p.unlimited_public_upload_until).getTime() > Date.now() && (
                            <button onClick={() => clearUnlimitedPublicUpload(p.id, p.username)} title="ביטול ההרשאה" className="rounded-lg p-1.5 text-red-400 hover:bg-red-500/10">
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={isAdmin ? 5 : 4} className="px-4 py-8 text-center text-sm text-gray-500">לא נמצאו משתמשים</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {showMoreButton}
    </div>
  );
}
