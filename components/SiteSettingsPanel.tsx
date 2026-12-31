"use client";
import { BUSINESS_RELEASE_CONFIRM, businessReleaseMessage } from "@/lib/business/release";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { MailWarning, Loader2, Eye, EyeOff, MessageSquare, Briefcase } from "lucide-react";

export default function SiteSettingsPanel({
  requireEmailVerification,
  forumButtonVisible,
  businessTrackReleased
}: {
  requireEmailVerification: boolean;
  forumButtonVisible: boolean;
  businessTrackReleased: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState(requireEmailVerification);
  const [forumBusy, setForumBusy] = useState(false);
  const [forumVisible, setForumVisible] = useState(forumButtonVisible);
  const [businessBusy, setBusinessBusy] = useState(false);
  const [businessReleased, setBusinessReleased] = useState(businessTrackReleased);

  async function toggleBusiness() {
    const next = !businessReleased;
    if (next && !confirm(BUSINESS_RELEASE_CONFIRM)) return;
    setBusinessBusy(true);
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ businessTrackReleased: next })
    });
    setBusinessBusy(false);
    if (res.ok) {
      setBusinessReleased(next);
      router.refresh();
      if (next) alert(businessReleaseMessage(await res.json().catch(() => ({}))));
    } else {
      const j = await res.json().catch(() => ({}));
      alert(j.error || "שגיאה בעדכון ההגדרה");
    }
  }

  async function toggle() {
    const next = !value;
    setBusy(true);
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requireEmailVerification: next })
    });
    setBusy(false);
    if (res.ok) {
      setValue(next);
      router.refresh();
    } else {
      const j = await res.json().catch(() => ({}));
      alert(j.error || "שגיאה בעדכון ההגדרה");
    }
  }

  async function toggleForum() {
    const next = !forumVisible;
    setForumBusy(true);
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ forumButtonVisible: next })
    });
    setForumBusy(false);
    if (res.ok) {
      setForumVisible(next);
      router.refresh();
    } else {
      const j = await res.json().catch(() => ({}));
      alert(j.error || "שגיאה בעדכון ההגדרה");
    }
  }

  return (
    <>
    <div className="card flex flex-col gap-4 p-6">
      <div className="flex items-center gap-2 text-lg font-bold text-white">
        <MailWarning className="h-5 w-5 text-primary-light" /> אימות מייל בהתחברות
      </div>
      <p className="text-sm text-gray-400">
        כאשר האפשרות פעילה, משתמשים שלא אימתו את כתובת המייל שלהם לא יוכלו להתחבר לאתר - הם יתבקשו לאמת קודם.
        כאשר האפשרות כבויה, כל משתמש יכול להירשם ולהתחבר מיד גם בלי לאמת מייל בכלל. ניתן להדליק/לכבות בכל עת בלחיצת כפתור.
      </p>
      <div className="flex items-center gap-3">
        <button
          onClick={toggle}
          disabled={busy}
          className={`relative h-8 w-14 shrink-0 rounded-full transition ${value ? "bg-primary" : "bg-surface2"}`}
        >
          <span
            className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition ${value ? "right-1" : "right-7"}`}
          />
        </button>
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin text-gray-400" />
        ) : (
          <span className={`text-sm font-bold ${value ? "text-primary-light" : "text-gray-400"}`}>
            {value ? "חובה לאמת מייל כדי להתחבר" : "אין צורך באימות מייל - הרשמה/כניסה חופשית"}
          </span>
        )}
      </div>
      <p className="text-xs text-gray-500">
        שימו לב: כדי שהאפשרות הזו תעבוד כראוי, יש לוודא פעם אחת שההגדרה &quot;Confirm email&quot; בלוח הבקרה של Supabase
        (Authentication → Providers → Email) כבויה. אחרת Supabase עצמו יחסום התחברות למשתמשים לא מאומתים, בלי קשר למתג הזה.
      </p>
    </div>

    <div className="card flex flex-col gap-4 p-6">
      <div className="flex items-center gap-2 text-lg font-bold text-white">
        <MessageSquare className="h-5 w-5 text-primary-light" /> כפתור הפורום בעמוד הבית
      </div>
      <p className="text-sm text-gray-400">
        שולט בהצגת הכפתור "פורום עוגן פליי" (מוביל לפורום) בעמוד הבית. כשמכובה, אף אחד לא רואה את הכפתור בכלל.
      </p>
      <div className="flex items-center gap-3">
        <button
          onClick={toggleForum}
          disabled={forumBusy}
          className={`relative h-8 w-14 shrink-0 rounded-full transition ${forumVisible ? "bg-primary" : "bg-surface2"}`}
        >
          <span
            className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition ${forumVisible ? "right-1" : "right-7"}`}
          />
        </button>
        {forumBusy ? (
          <Loader2 className="h-4 w-4 animate-spin text-gray-400" />
        ) : (
          <span className={`flex items-center gap-1.5 text-sm font-bold ${forumVisible ? "text-primary-light" : "text-gray-400"}`}>
            {forumVisible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            {forumVisible ? "כפתור הפורום מוצג בעמוד הבית" : "כפתור הפורום מוסתר לגמרי"}
          </span>
        )}
      </div>
    </div>
    <div className="card flex flex-col gap-4 p-6">
      <div className="flex items-center gap-2 text-lg font-bold text-white">
        <Briefcase className="h-5 w-5 text-primary-light" /> מסלול עסקי (אפליקציות בתשלום)
      </div>
      <p className="text-sm text-gray-400">
        כשהאפשרות כבויה, רק המנהל רואה את המסלול: ההסברים, החשבון העסקי, אפליקציות בתשלום והקנייה. כשהיא פעילה, כולם רואים אותו, וכל מפתח עם PRO MAX יכול לחתום על ההסכם ולפתוח חשבון.
        האתר החינמי לא משתנה בשום מצב.
      </p>
      <div className="flex items-center gap-3">
        <button
          onClick={toggleBusiness}
          disabled={businessBusy}
          className={`relative h-8 w-14 shrink-0 rounded-full transition ${businessReleased ? "bg-primary" : "bg-surface2"}`}
        >
          <span
            className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition ${businessReleased ? "right-1" : "right-7"}`}
          />
        </button>
        {businessBusy ? (
          <Loader2 className="h-4 w-4 animate-spin text-gray-400" />
        ) : (
          <span className={`text-sm font-bold ${businessReleased ? "text-primary-light" : "text-gray-400"}`}>
            {businessReleased ? "המסלול משוחרר לכל המשתמשים" : "המסלול גלוי רק למנהל"}
          </span>
        )}
      </div>
    </div>
    </>
  );
}
