import Link from "next/link";
import { Gem, HardDrive, LayoutGrid, UploadCloud, Images, Zap, Crown } from "lucide-react";
import { LIMITS, PRO_MAX } from "@/lib/constants";

export const metadata = { title: "מה חדש — עוגן פליי" };

const PERKS = [
  { icon: LayoutGrid, title: `עד ${LIMITS.proMax.maxApps} אפליקציות פרטיות`, desc: `במקום ${LIMITS.pro.maxApps} ב-PRO.` },
  { icon: HardDrive, title: `עד ${LIMITS.proMax.maxFileMb}MB לקובץ`, desc: `במקום ${LIMITS.pro.maxFileMb}MB ב-PRO.` },
  {
    icon: UploadCloud,
    title: "העלאה אחת של עד 1GB בחודש",
    desc: `בהעלאה פרטית או בגרסה חדשה, בלי לבקש אישור חריג. מתחדשת ${PRO_MAX.bigUploadEveryDays} יום אחרי הניצול.`
  },
  { icon: Images, title: `עד ${LIMITS.proMax.maxScreenshots} צילומי מסך`, desc: `במקום ${LIMITS.pro.maxScreenshots}.` },
  { icon: Zap, title: "קדימות בבדיקה", desc: "האפליקציות והגרסאות הפרטיות שלכם מוצגות ראשונות בתור הבדיקה של הצוות." },
  { icon: Gem, title: "סימון יהלום סגול", desc: "ליד השם שלכם בפרופיל, בפורום, בביקורות וברשימת המשתמשים." },
  { icon: Crown, title: "כל יתרונות ה-PRO", desc: "כולל השהיית הורדה בלי הגבלת זמן, ולייקים, תגובות וצ'אט פתוחים תמיד." }
];

export default function WhatsNewPage() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <div className="card flex flex-col items-center gap-3 border border-purple-500/30 bg-purple-500/5 p-8 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-purple-500/20 text-purple-400">
          <Gem className="h-7 w-7" />
        </div>
        <p className="text-xs font-bold text-purple-400">עדכון חדש באתר</p>
        <h1 className="text-2xl font-black text-white">מסלול PRO MAX</h1>
        <p className="max-w-md text-sm text-gray-300">
          מסלול חדש למפתחים שהאפליקציות שלהם באמת בשימוש: יותר מקום, קבצים גדולים יותר ועוד כמה יתרונות.
        </p>
      </div>

      <section className="card p-6">
        <h2 className="mb-4 text-lg font-black text-white">מה מקבלים?</h2>
        <ul className="flex flex-col gap-4">
          {PERKS.map((p) => (
            <li key={p.title} className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-purple-500/15 text-purple-400">
                <p.icon className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-white">{p.title}</p>
                <p className="mt-0.5 text-xs text-gray-400">{p.desc}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="card flex flex-col gap-3 p-6">
        <h2 className="text-lg font-black text-white">איך מקבלים את המסלול?</h2>
        <p className="text-sm text-gray-300">
          כשהאפליקציות הפרטיות שלכם מגיעות ל-<b className="text-white">{PRO_MAX.downloads.toLocaleString("he-IL")} הורדות</b>, המסלול
          ניתן אוטומטית ותקבלו התראה.
        </p>
        <ul className="list-disc pr-5 text-sm text-gray-400">
          <li>נספרות רק אפליקציות פרטיות שהעליתם מאזור המפתח, לא הצעות למאגר הציבורי.</li>
          <li>נספרות רק הורדות של משתמשים אחרים. הורדות שלכם לא נספרות.</li>
          <li>אותו משתמש נספר עד {PRO_MAX.perUserCap} הורדות לכל אפליקציה.</li>
          <li>באפליקציה שיתופית ההורדות מתחלקות שווה בשווה בין שני השותפים.</li>
        </ul>
        <p className="text-sm text-gray-400">את ההתקדמות שלכם אפשר לראות בפרופיל, באזור המפתח.</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/profile" className="btn-primary">לפרופיל שלי</Link>
          <Link href="/about" className="btn-ghost">על המסלולים באתר</Link>
        </div>
      </section>
    </div>
  );
}
