"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Play, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

// "הפעלה בדפדפן" - פותח את האפליקציה בכלי חיצוני (apx, xnet2.co.il) שמריץ קובצי APK ממש
// בדפדפן של המבקר, בלי להתקין כלום ובלי לגעת בשרת שלנו (הריצה כולה בצד הלקוח של הכלי
// החיצוני). אנחנו רק מספקים כתובת הורדה חתומה זמנית לקובץ - בדיוק כמו קישור הורדה רגיל,
// רק שבמקום לרדת למכשיר הוא נטען ישירות לתוך הכלי שמריץ אותו. ראו lib/appKind.ts (isApk) -
// מוצג רק לאפליקציות אנדרואיד, לא לתוכנות מחשב.
const APX_BASE_URL = "https://xnet2.co.il/apx/";

export default function LaunchAppButton({ appId }: { appId: string }) {
  const router = useRouter();
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLaunch() {
    setError("");
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.push(`/login?redirect=/apps/${appId}`);
      return;
    }

    setLoading(true);
    // פותחים חלון ריק מיד (בתוך אותה לחיצת עכבר) ורק אחר כך ממלאים אותו בכתובת - אחרת
    // חלק מהדפדפנים חוסמים את הפתיחה כי ה-fetch הקודם מבטל את "מחווה המשתמש" הנדרשת.
    const win = window.open("", "_blank", "noopener,noreferrer");
    try {
      const res = await fetch(`/api/apps/${appId}/launch-url`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        win?.close();
        setError(json.error || "אירעה שגיאה בהפעלת האפליקציה");
        return;
      }
      if (win) win.location.href = `${APX_BASE_URL}?apk=${encodeURIComponent(json.url)}`;
    } catch {
      win?.close();
      setError("אירעה שגיאה בהפעלת האפליקציה");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col items-center gap-1 sm:items-start">
      <button onClick={handleLaunch} disabled={loading} className="btn-ghost">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
        {loading ? "פותח..." : "הפעלה בדפדפן (ניסיון, בלי התקנה)"}
      </button>
      {error && <p className="text-sm text-red-400">{error}</p>}
    </div>
  );
}
