"use client";
import { Clock, Gauge, Loader2 } from "lucide-react";
import { formatBytes, formatEta, type UploadSnapshot } from "@/lib/uploadProgress";

// פס התקדמות אמיתי להעלאה: אחוזים, כמה הועלה מתוך כמה, מהירות וזמן שנותר.
export default function UploadProgress({
  snapshot,
  label,
  phase
}: {
  snapshot: UploadSnapshot | null;
  label: string;
  // טקסט חלופי לשלבים שאינם שליחת בייטים (למשל חילוץ אייקון או שמירה)
  phase?: string;
}) {
  const percent = snapshot ? Math.floor(snapshot.percent) : 0;
  const done = !!snapshot && snapshot.totalBytes > 0 && snapshot.loadedBytes >= snapshot.totalBytes;
  const title = phase ?? (done ? "הקבצים הועלו - שומרים את הפרטים..." : label);

  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="flex min-w-0 items-center gap-2 font-bold text-white">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary-light" />
          <span className="truncate">{title}</span>
        </span>
        {!phase && <span className="shrink-0 font-black tabular-nums text-primary-light">{percent}%</span>}
      </div>

      {!phase && (
        <>
          <div
            role="progressbar"
            aria-label={label}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-3 w-full overflow-hidden rounded-full bg-white/10"
          >
            <div
              className="h-full rounded-full bg-gradient-to-l from-primary to-accent transition-[width] duration-500 ease-out"
              style={{ width: `${snapshot ? snapshot.percent : 0}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-gray-400">
            <span className="tabular-nums">
              הועלו {formatBytes(snapshot?.loadedBytes ?? 0)} מתוך {formatBytes(snapshot?.totalBytes ?? 0)}
            </span>
            {snapshot?.bytesPerSec ? (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Gauge className="h-3.5 w-3.5" />
                {formatBytes(snapshot.bytesPerSec)} לשנייה
              </span>
            ) : null}
            {!done && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                {snapshot?.etaSec != null ? `נשארו ${formatEta(snapshot.etaSec)}` : "מחשבים זמן נותר..."}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
