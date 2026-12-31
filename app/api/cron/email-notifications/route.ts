import { NextResponse } from "next/server";
import { runEmailDigestBatch } from "@/lib/emailNotifications";
import { runBusinessJobs } from "@/lib/business/jobs";

export const dynamic = "force-dynamic";

// נקרא ע"י cron בשרת (ראו crontab - סקריפט שמריץ curl עם הכותרת הזו כל כמה דקות) כדי
// לשלוח דייג'סט מייל להתראות ממתינות, בתוך המכסה/חלון השעות שהוגדרו בניהול.
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "לא מורשה" }, { status: 401 });
  }

  // אותו cron מריץ גם את בדיקת ה-AI לאפליקציות בתשלום ואת הדוח היומי ב-SMS (lib/business/jobs.ts).
  const [result, business] = await Promise.all([runEmailDigestBatch(), runBusinessJobs()]);
  return NextResponse.json({ ...result, business }, { status: result.ok ? 200 : 500 });
}
