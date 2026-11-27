import Link from "next/link";
import { Gem } from "lucide-react";
import { PRO_MAX, nextBigUploadDate } from "@/lib/constants";

// כרטיס PRO MAX באזור המפתח: למי שיש את המסלול - מצב ההעלאה החודשית הגדולה;
// למי שעדיין אין - כמה הורדות מזכות כבר נצברו מתוך הסף.
export default function ProMaxCard({
  isProMax,
  bigUploadUsedAt,
  qualifiedDownloads
}: {
  isProMax: boolean;
  bigUploadUsedAt: string | null;
  // null = לא חושב (למשל מי שהמסלול הוסר ממנו) - לא מציגים התקדמות.
  qualifiedDownloads: number | null;
}) {
  if (!isProMax && qualifiedDownloads === null) return null;

  const next = nextBigUploadDate(bigUploadUsedAt);
  const count = Math.min(qualifiedDownloads ?? 0, PRO_MAX.downloads);
  const percent = Math.round((count / PRO_MAX.downloads) * 100);

  return (
    <div className="card flex flex-col gap-3 border border-purple-500/30 bg-purple-500/5 p-5">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-purple-500/15 text-purple-400">
          <Gem className="h-5 w-5" />
        </div>
        <div className="flex-1">
          <p className="font-black text-white">{isProMax ? "מסלול PRO MAX פעיל" : "בדרך ל-PRO MAX"}</p>
          <p className="text-xs text-gray-400">
            {isProMax
              ? next
                ? `ההעלאה הגדולה (עד 1GB) נוצלה - תתפנה שוב ב-${next.toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem" })}`
                : "העלאה גדולה אחת (עד 1GB) זמינה לך עכשיו, בהעלאה פרטית"
              : `${count.toLocaleString("he-IL")} מתוך ${PRO_MAX.downloads.toLocaleString("he-IL")} הורדות מאפליקציות פרטיות`}
          </p>
        </div>
        <Link href="/whats-new" className="shrink-0 text-xs font-bold text-purple-400 hover:underline">
          פרטים
        </Link>
      </div>
      {!isProMax && (
        <>
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface2">
            <div className="h-full rounded-full bg-purple-500" style={{ width: `${percent}%` }} />
          </div>
          <p className="text-[11px] text-gray-500">
            נספרות רק הורדות של משתמשים אחרים, עד {PRO_MAX.perUserCap} לכל משתמש בכל אפליקציה. לכן המספר יכול להיות נמוך ממונה ההורדות.
          </p>
        </>
      )}
    </div>
  );
}
