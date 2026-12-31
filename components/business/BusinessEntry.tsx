import Link from "next/link";
import { Briefcase, ChevronLeft } from "lucide-react";
import { PAYMENTS } from "@/lib/constants";

const Beta = () => (
  <span className="inline-block shrink-0 rounded-full bg-gold px-2 py-0.5 align-middle text-[11px] font-black leading-none text-[#241a02]">בטא</span>
);

// הכניסה למסלול העסקי בפרופיל. מוצג רק כשהמסלול גלוי למשתמש.
// מי שעוד אין לו חשבון עסקי, גם משתמש רגיל, רואה פרסומת; בעל חשבון רואה כניסה קצרה.
export default function BusinessEntry({ isBusiness, isProMax, isDeveloper }: { isBusiness: boolean; isProMax: boolean; isDeveloper: boolean }) {
  if (isBusiness) {
    return (
      <Link href="/business" className="biz-hero flex flex-col gap-4 rounded-2xl border border-gold/40 p-5 transition hover:border-gold sm:flex-row sm:items-center">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gold/20 text-gold"><Briefcase className="h-6 w-6" /></span>
        <span className="flex-1">
          <span className="block text-lg font-black text-white">החשבון העסקי שלי <Beta /></span>
          <span className="block text-sm text-gray-400">מכירות, יתרה, מפתחות והעלאת אפליקציה בתשלום</span>
        </span>
        <span className="biz-btn text-sm">כניסה לחשבון <ChevronLeft className="h-4 w-4" /></span>
      </Link>
    );
  }

  const facts = [
    [`${100 - PAYMENTS.siteSharePercent}%`, "מהמחיר שלך, פחות עמלת תשלום"],
    [`${PAYMENTS.maxFileMb / 1024}GB`, "לכל אפליקציה או תוכנה"],
    ["פעם בחודש", "הכסף עובר ל-PayPal שלך"]
  ];
  return (
    <section className="biz-hero flex flex-col gap-5 rounded-2xl border border-gold/40 p-6">
      <div>
        <h2 className="text-2xl font-black text-white">{isDeveloper ? "האפליקציות שלך יכולות להרוויח כסף" : "יש לך רעיון לאפליקציה? אפשר להרוויח ממנו"} <Beta /></h2>
        <p className="mt-1.5 text-sm leading-relaxed text-gray-300">
          {isDeveloper
            ? "במסלול העסקי קובעים מחיר, ואנחנו דואגים לתשלום, למסירה ולפרסום."
            : "חדש בעוגן פליי: מסלול עסקי למפתחים. בונים אפליקציה או תוכנה, קובעים מחיר, ואנחנו דואגים לכל השאר."}
        </p>
      </div>
      <dl className="grid gap-4 sm:grid-cols-3">
        {facts.map(([big, small]) => (
          <div key={big} className="flex flex-col"><dt className="order-2 text-xs text-gray-400">{small}</dt><dd className="text-xl font-black text-gold">{big}</dd></div>
        ))}
      </dl>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Link href="/business" className="biz-btn justify-center text-sm">
          {isProMax ? "פתיחת חשבון עסקי" : "איך זה עובד"} <ChevronLeft className="h-4 w-4" />
        </Link>
        <p className="text-xs leading-relaxed text-gray-400">
          {!isProMax && "המסלול פתוח למפתחים עם PRO MAX. "}
          <b className="text-accent">האתר עצמו נשאר חינמי ונוח כמו תמיד.</b> זו רק תוספת למי שרוצה.
        </p>
      </div>
    </section>
  );
}
