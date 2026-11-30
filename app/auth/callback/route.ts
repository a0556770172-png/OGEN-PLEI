import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { grantReferralIfPending, extractClientIp, linkReferralFromCookie } from "@/lib/referral";
import { safeRedirect } from "@/lib/safeRedirect";

function returnToApp(searchParams: URLSearchParams) {
  const params = new URLSearchParams(searchParams);
  params.delete("app");
  // URLSearchParams מקודד כל תו מיוחד, כך שאין אפשרות להזריק HTML/סקריפט לדף
  const link = `ogenplay://auth/callback?${params.toString()}`;
  const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>חזרה לאפליקציה</title></head>
<body style="margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;background:#0a0b10;color:#f3f4f6;font-family:sans-serif">
<p>ההתחברות הצליחה.</p>
<a href="${link.replace(/&/g, "&amp;")}" style="background:#7c5cff;color:#fff;padding:14px 28px;border-radius:14px;text-decoration:none;font-weight:bold">חזרה לאפליקציה</a>
<script>location.replace(${JSON.stringify(link)})</script></body></html>`;
  return new NextResponse(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" }
  });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  // חשוב: לא משתמשים ב-origin של new URL(request.url) - מאחורי nginx זה לפעמים
  // מחזיר http://localhost:3000 (כתובת ה-Next.js הפנימית) במקום הדומיין האמיתי,
  // גם כשה-Host header שנשלח מ-nginx תקין. בונים origin ידנית מה-headers במקום.
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") ?? "https";
  const origin = `${proto}://${host}`;
  const code = searchParams.get("code");
  const isRecovery = searchParams.get("flow") === "recovery";
  const isOAuth = searchParams.get("flow") === "oauth";

  // התחברות Google מתוך אפליקציית האנדרואיד: ההתחברות עצמה נעשית בדפדפן (Google חוסם אותה בתוך
  // אפליקציה), אבל את הקוד רק האפליקציה יכולה להמיר לסשן - אז מחזירים אותו אליה בלי לגעת בו.
  if (searchParams.get("app") === "1") return returnToApp(searchParams);

  if (code) {
    const supabase = createServerSupabase();
    await supabase.auth.exchangeCodeForSession(code);

    // איפוס סיסמה: הקוד יצר סשן זמני. מפנים לעמוד קביעת סיסמה חדשה (לא נותנים תגמול הפניה).
    if (isRecovery) {
      return NextResponse.redirect(`${origin}/reset-password`);
    }

    // המייל אומת בדיוק עכשיו - זה הרגע לתת תגמול הפניה (אם המשתמש נרשם דרך קישור של חבר).
    // אידמפוטנטי; נכשל בשקט כדי לא לחסום את זרימת ההתחברות.
    let user: any = null;
    try {
      ({ data: { user } } = await supabase.auth.getUser());
      // הרשמה חדשה עם Google: בהרשמה רגילה קוד ההפניה נשלח עם פרטי ההרשמה והטריגר
      // handle_new_user מקשר את referred_by. דרך Google אי אפשר לשלוח אותו, ולכן משתמש
      // שהגיע מקישור של חבר נרשם בלי קישור - והמפנה לא קיבל כלום. כאן קוראים את הקוד
      // מהעוגייה ogen_ref (ראו lib/referralClient.ts) ומקשרים לפני מתן התגמול.
      if (user && isOAuth && Date.now() - new Date(user.created_at).getTime() < 10 * 60 * 1000) {
        await linkReferralFromCookie(user.id, request.headers.get("cookie"));
      }
      if (user) await grantReferralIfPending(user.id, extractClientIp(request.headers));
    } catch {
      // ignore
    }

    // התחברות/הרשמה עם Google (בניגוד לאימות מייל רגיל) - יש כבר סשן פעיל בדיוק עכשיו,
    // אז מנווטים ישר פנימה במקום להראות שוב את מסך ההתחברות (אין למשתמש כזה סיסמה בכלל).
    // לדף הבית, בדיוק כמו בהתחברות רגילה - ראו app/login/page.tsx - אלא אם המשתמש הגיע מעמוד
    // מסוים (למשל אפליקציה שרצה להוריד ונדרש להתחבר): אז חוזרים בדיוק לשם (נתיב פנימי בלבד).
    // חריג: משתמש שנרשם עכשיו לראשונה עם Google מקבל קודם מסך לבחירת שם משתמש
    // (אחרת נשאר לו השם שנוצר אוטומטית מהמייל) - ראו app/welcome/username/page.tsx - ואחריו חוזר לאותו עמוד.
    if (isOAuth) {
      const dest = safeRedirect(searchParams.get("redirect"));
      const justCreated = user && Date.now() - new Date(user.created_at).getTime() < 10 * 60 * 1000;
      if (justCreated && !user.user_metadata?.username_chosen) {
        const q = dest !== "/" ? `?redirect=${encodeURIComponent(dest)}` : "";
        return NextResponse.redirect(`${origin}/welcome/username${q}`);
      }
      return NextResponse.redirect(`${origin}${dest}`);
    }
  }

  if (isRecovery) return NextResponse.redirect(`${origin}/reset-password`);
  return NextResponse.redirect(`${origin}/login?confirmed=1`);
}
