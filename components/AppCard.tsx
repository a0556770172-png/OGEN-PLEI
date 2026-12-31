"use client";
import { memo } from "react";
import DeveloperCredit from "@/components/DeveloperCredit";
import Link from "next/link";
import Image from "next/image";
import { Download, Package, User, Pin, ArrowUpCircle, Flame } from "lucide-react";
import type { AppRow, Category } from "@/types/database";
import { formatFileSize } from "@/lib/format";
import { isRecentlyUpdated } from "@/lib/updatedBadge";
import UpdatedBadge from "./UpdatedBadge";
import AppSourceTag from "./AppSourceTag";
import StaffSourceToggle from "./StaffSourceToggle";

// הכרטיס נפתח בחלונית צפה (Modal) במקום ניווט לעמוד נפרד, כדי לשמור על מקום הגלילה
// (פיצ'ר 2a). לחיצה על שם המעלה מובילה לעמוד המשתמש שלו (פיצ'ר 3b) - עם עצירת ההתפשטות
// כדי שלא ייפתח גם המודל. hasUpdate מציג סימון "עדכון זמין" (פיצ'ר 5).
function AppCard({
  app,
  iconUrl,
  categories,
  hasUpdate = false,
  heat,
  viewerIsStaff = false,
  onOpen
}: {
  app: AppRow;
  iconUrl?: string | null;
  categories?: Category[];
  hasUpdate?: boolean;
  // "החמים שלנו": הורדות בשבוע האחרון (מוצג רק במצב החמים)
  heat?: number;
  // צוות פיקוח/מנהל - האות פ/צ היא כפתור להעברה בין פרטית לציבורית
  viewerIsStaff?: boolean;
  // מקבל את app.id (ולא נקרא בלי פרמטרים) כדי שהאב יוכל להעביר פונקציה אחת קבועה לכל
  // הכרטיסים (ראו AppGrid openModal) - memo למטה היה חסר תועלת בלי זה.
  onOpen?: (id: string) => void;
}) {
  const category = categories?.find((c) => c.value === app.category)?.label ?? app.category;
  const recentlyUpdated = isRecentlyUpdated(app.last_updated_at);

  return (
    <div
      // הרחפה (translateY -6px) ב-CSS טהור במקום framer-motion - אותה תחושה חזותית, בלי
      // JS שרץ בכל ריחוף/עיבוד מחדש של עשרות כרטיסים בעמוד הבית. ה-transition עצמו מגיע
      // מ-.card ב-globals.css (שם גם נוסף transform לרשימה); כאן רק קובעים את ערך ה-hover.
      className="card group relative cursor-pointer overflow-hidden p-5 outline-none hover:-translate-y-1.5 focus-visible:ring-2 focus-visible:ring-primary/50"
      // הלחיצה השנייה של לחיצה כפולה לא פותחת שוב (אחרת היא פתחה אפליקציה מתחת לחלונית שנסגרה)
      onClick={(e) => {
        if (e.detail > 1) return;
        onOpen?.(app.id);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen?.(app.id);
        }
      }}
      role="button"
      tabIndex={0}
      aria-label={`פתיחת ${app.name}`}
    >
      <div className="absolute inset-x-0 top-0 h-px shimmer-border opacity-0 transition-opacity duration-500 group-hover:opacity-100" />

      {/* סימונים עדינים בפינה - נעוץ ע"י מנהל / עדכון גרסה זמין / עודכן לאחרונה (לא מעמיסים על הכרטיס) */}
      {(app.price_cents != null || app.pinned || hasUpdate || recentlyUpdated || heat !== undefined) && (
        <div className="absolute left-3 top-3 z-10 flex items-center gap-1.5">
          {app.price_cents != null && (
            <span dir="ltr" className="rounded-full bg-gold px-2 py-0.5 text-[11px] font-black text-[#241a02]">${(app.price_cents / 100).toFixed(2)}</span>
          )}
          {app.admin_preview && (
            <span className="rounded-full bg-primary/20 px-2 py-0.5 text-[10px] font-bold text-primary-light ring-1 ring-primary/40">מוצג רק לך</span>
          )}
          {heat !== undefined && (
            <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/20 px-2 py-0.5 text-[10px] font-bold text-orange-300 ring-1 ring-orange-400/40">
              <Flame className="h-3 w-3" /> {heat > 0 ? `${heat.toLocaleString("he-IL")} השבוע` : "מבוקש"}
            </span>
          )}
          {hasUpdate && (
            <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-bold text-accent ring-1 ring-accent/30">
              <ArrowUpCircle className="h-3 w-3" /> עדכון
            </span>
          )}
          {!hasUpdate && <UpdatedBadge lastUpdatedAt={app.last_updated_at} size="sm" />}
          {app.pinned && (
            <span className="inline-flex items-center gap-1 rounded-full bg-gold/15 px-2 py-0.5 text-[10px] font-bold text-gold ring-1 ring-gold/30">
              <Pin className="h-3 w-3" /> נעוץ
            </span>
          )}
        </div>
      )}

      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-surface2 ring-1 ring-border">
            {iconUrl ? (
              <Image src={iconUrl} alt={app.name} width={64} height={64} loading="lazy" className="h-full w-full object-cover" />
            ) : (
              <Package className="h-8 w-8 text-primary-light" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-lg font-bold text-white">{app.name}</h3>
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
              <span>{category} · גרסה {app.version}</span>
              {viewerIsStaff ? (
                <StaffSourceToggle appId={app.id} appName={app.name} source={app.source} />
              ) : (
                <AppSourceTag source={app.source} size="letter" />
              )}
            </p>
          </div>
        </div>
        <p className="line-clamp-2 text-sm text-gray-400">{app.short_description}</p>
        <div className="flex items-center justify-between text-xs text-gray-500">
          <span className="inline-flex items-center gap-1">
            <Download className="h-3.5 w-3.5" /> {app.downloads_count.toLocaleString("he-IL")} הורדות
            {app.developer?.username && (
              <>
                <span className="text-gray-700">·</span>
                <DeveloperCredit app={app} stopPropagation />
              </>
            )}
          </span>
          <span>{formatFileSize(app.file_size_bytes)}</span>
        </div>
      </div>
    </div>
  );
}

export default memo(AppCard);
