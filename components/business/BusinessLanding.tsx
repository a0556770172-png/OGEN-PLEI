import { AlertTriangle, Banknote, HardDrive, KeyRound, Megaphone, ShieldCheck, Store, Users } from "lucide-react";
import StillFree from "./StillFree";
import EarningsCalculator from "./EarningsCalculator";
import { PAYMENTS } from "@/lib/constants";

const BENEFITS = [
  { icon: Store, title: "החנות כבר מוכנה", text: "עמוד מכירה, תשלום, קבלת הכסף ומסירה לקונה. לא צריך לבנות אתר ולא לחבר סליקה." },
  { icon: Users, title: "הקהל כבר כאן", text: "האפליקציה מופיעה בחנות ובמדף הפרימיום, מול אנשים שמחפשים בדיוק אפליקציות לציבור שלנו." },
  { icon: Megaphone, title: "פרסום מובנה", text: "עוקבים ומנויים מקבלים התראה כשהאפליקציה עולה, ויש לך קישור אחד לשיתוף בכל מקום." },
  { icon: KeyRound, title: "הגנה על העבודה שלך", text: "קובץ נעול עד התשלום, מפתח הפעלה חד-פעמי לכל קונה, או הפעלה אישית מולך." },
  { icon: HardDrive, title: `קבצים עד ${PAYMENTS.maxFileMb / 1024}GB`, text: "בלי הגבלת גודל עד לתקרה הזו, לכל אפליקציה ולכל תוכנה, וגם לכל גרסה חדשה." },
  { icon: Banknote, title: "כסף פעם בחודש", text: "בסביבות הראשון לחודש היתרה עוברת ל-PayPal שלך. כל מכירה מופיעה מיד בחשבון." },
  { icon: ShieldCheck, title: "חנות נקייה", text: "כל אפליקציה נבדקת לפני הפרסום. לכן הקונים סומכים על מה שנמכר כאן." }
];

const STEPS = ["חותמים על ההסכם ופותחים חשבון עסקי", "מעלים אפליקציה וקובעים מחיר בדולרים", "האפליקציה נבדקת ועולה למכירה", "הקונים משלמים, והיתרה שלך גדלה"];

export default function BusinessLanding({ feePercent, feeFixedCents, children }: { feePercent: number; feeFixedCents: number; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-10">
      <section className="biz-hero rounded-3xl border border-gold/30 px-6 py-12 text-center sm:px-12">
        <h1 className="mx-auto max-w-2xl text-balance text-4xl font-black leading-tight text-white sm:text-5xl">האפליקציה שלך יכולה להרוויח כסף</h1>
        <p className="mx-auto mt-4 max-w-xl text-lg text-gray-400">
          אתם מפתחים, ואנחנו דואגים לכל השאר: מכירה, תשלום, מסירה ופרסום. {100 - PAYMENTS.siteSharePercent}% מהמחיר נשארים שלך, פחות עמלת התשלום.
        </p>
      </section>

      <StillFree />

      <PaypalNotice />

      <section className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
        {BENEFITS.map((b) => (
          <div key={b.title} className="flex gap-4">
            <b.icon className="mt-1 h-6 w-6 shrink-0 text-gold" />
            <div>
              <h3 className="font-black text-white">{b.title}</h3>
              <p className="text-sm leading-relaxed text-gray-400">{b.text}</p>
            </div>
          </div>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <EarningsCalculator feePercent={feePercent} feeFixedCents={feeFixedCents} />
        <section className="card p-6">
          <h2 className="text-xl font-black text-white">איך זה עובד</h2>
          <ol className="mt-4 flex flex-col gap-4">
            {STEPS.map((s, i) => (
              <li key={s} className="flex items-center gap-3 text-gray-300">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gold/15 font-black text-gold">{i + 1}</span> {s}
              </li>
            ))}
          </ol>
          <p className="mt-5 text-xs leading-relaxed text-gray-500">
            המחיר בין {PAYMENTS.minPriceCents / 100}$ ל-{PAYMENTS.maxPriceCents / 100}$. מומלץ 3$ ומעלה, כי בעמלת התשלום יש גם סכום קבוע קטן, ובמחיר נמוך היא תופסת אחוז קצת גבוה יותר.
            העברה בנקאית אפשרית רק במקרים מיוחדים, מ-{PAYMENTS.bankMinIls} ₪.
            אפליקציה שלא נקנתה אפילו פעם אחת במשך {PAYMENTS.unsoldAlertDays} יום עלולה להיות מוקפאת עד לבירור.
          </p>
        </section>
      </div>

      {children}
    </div>
  );
}

function PaypalNotice() {
  return (
    <section className="flex gap-4 rounded-2xl border border-gold/50 bg-gold/10 p-5">
      <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-gold" />
      <div>
        <h2 className="text-lg font-black text-white">חשוב מאוד: צריך שיהיה לכם חשבון PayPal</h2>
        <p className="mt-1 text-sm leading-relaxed text-gray-300">
          לשם אנחנו מעבירים את הכסף שתרוויחו. אם אין לכם עדיין חשבון, פתחו אותו לפני החתימה על ההסכם, וודאו שהוא פעיל ויכול לקבל כסף.
        </p>
      </div>
    </section>
  );
}
