import { runAiReviews } from "./aiReview";
import { runDailyReport } from "./dailyReport";
import { isShabbat } from "./schedule";
import { alertUnsoldApps } from "./unsold";

// רץ מתוך ה-cron הקיים (app/api/cron/email-notifications), כל כמה דקות. בשבת לא עושים כלום.
export async function runBusinessJobs(): Promise<{ aiReviews: number; unsold: number; dailyReport: boolean }> {
  if (isShabbat()) return { aiReviews: 0, unsold: 0, dailyReport: false };
  const aiReviews = await runAiReviews().catch((e) => (console.error("ai reviews:", e?.message), 0));
  const unsold = await alertUnsoldApps().catch((e) => (console.error("unsold apps:", e?.message), 0));
  const dailyReport = await runDailyReport().catch((e) => (console.error("daily report:", e?.message), false));
  return { aiReviews, unsold, dailyReport };
}
