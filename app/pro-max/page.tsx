import Link from "next/link";
import { Crown, Heart, Download } from "lucide-react";
import { LIMITS, PRO_MAX, KOFI } from "@/lib/constants";

export const metadata = { title: "מסלול PRO MAX — עוגן פליי" };

// עמוד הסבר ציבורי על PRO MAX: מה מקבלים, ואיך מקבלים אותו.
export default function ProMaxPage() {
  const plan = LIMITS.proMax;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8">
      <section className="text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-gold to-primary shadow-glow">
          <Crown className="h-7 w-7 text-[#fff]" />
        </div>
        <h1 className="text-4xl font-black">מסלול PRO MAX</h1>
        <p className="mx-auto mt-4 max-w-xl text-lg text-gray-400">
          מסלול מעל PRO, עם יותר מקום ויותר יתרונות. מקבלים אותו בשתי דרכים. מדובר בתשלום חד-פעמי, בלי חידוש אוטומטי.
        </p>
      </section>

      <section className="card flex flex-col gap-3 p-6">
        <h2 className="text-xl font-bold text-white">מה כולל PRO MAX</h2>
        <ul className="list-disc space-y-1 pr-5 text-gray-300">
          <li>עד {plan.maxApps} אפליקציות/תוכנות לחשבון (במקום {LIMITS.pro.maxApps} ב-PRO).</li>
          <li>עד {plan.maxFileMb}MB לקובץ, והעלאה פרטית אחת של עד {PRO_MAX.bigUploadMb}MB בכל {PRO_MAX.bigUploadEveryDays} ימים.</li>
          <li>עד {plan.maxScreenshots} צילומי מסך לאפליקציה.</li>
          <li>קדימות בבדיקה, וסימון יהלום סגול.</li>
        </ul>
      </section>

      <section className="card flex flex-col gap-3 p-6">
        <div className="flex items-center gap-2 text-xl font-bold text-white">
          <Download className="h-5 w-5 text-primary-light" /> דרך ראשונה: מההורדות
        </div>
        <p className="text-gray-300">
          כשאפליקציות פרטיות שהעליתם מגיעות ל-{PRO_MAX.downloads.toLocaleString("he-IL")} הורדות מזכות של משתמשים אחרים, PRO MAX מתווסף לחשבון אוטומטית. כל משתמש נספר עד {PRO_MAX.perUserCap} הורדות לכל אפליקציה.
        </p>
      </section>

      <section className="card flex flex-col gap-3 p-6">
        <div className="flex items-center gap-2 text-xl font-bold text-white">
          <Heart className="h-5 w-5 text-gold" /> דרך שנייה: תרומה חד-פעמית של {KOFI.minAmountUsd}$
        </div>
        <ol className="list-decimal space-y-2 pr-5 text-gray-300">
          <li>התחברו לאתר, ובפרופיל שלכם תקבלו קוד חד-פעמי (תקף {KOFI.codeValidDays} ימים).</li>
          <li>תורמים {KOFI.minAmountUsd}$ בדף Ko-fi של האתר, ומדביקים את הקוד בשדה ההודעה.</li>
          <li>אחרי שהתרומה מאושרת, PRO MAX מתווסף לחשבון אוטומטית, עם התראה.</li>
        </ol>
        <p className="text-sm text-gray-500">
          התשלום מתבצע באתר Ko-fi, והאתר לא רואה את פרטי הכרטיס שלכם. ייתכן שחלק מהסכום ייגבה כעמלות של Ko-fi או של ספק התשלום, לפי ההגדרות שלהם.
        </p>
        <a href={KOFI.url} target="_blank" rel="noopener noreferrer" className="btn-primary flex items-center gap-2 self-start">
          <Heart className="h-4 w-4" /> לדף התרומה ב-Ko-fi
        </a>
      </section>

      <div className="text-center">
        <Link href="/profile" className="btn-ghost">חזרה לפרופיל</Link>
      </div>
    </div>
  );
}
