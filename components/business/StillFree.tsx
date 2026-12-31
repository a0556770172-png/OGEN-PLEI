import { Heart } from "lucide-react";

// ההבטחה שחוזרת בכל מקום שמדבר על המסלול העסקי: האתר עצמו לא השתנה.
export default function StillFree({ className = "" }: { className?: string }) {
  return (
    <section className={`flex gap-4 rounded-2xl border border-accent/40 bg-accent/5 p-5 text-right ${className}`}>
      <Heart className="mt-0.5 h-6 w-6 shrink-0 text-accent" />
      <div>
        <h2 className="text-lg font-black text-white">עוגן פליי נשאר חינמי, בדיוק כמו תמיד</h2>
        <p className="mt-1 text-sm leading-relaxed text-gray-300">
          כל מה שהכרתם ממשיך כרגיל: מורידים בחינם, מעלים בחינם, ונוח כמו שהיה. המסלול העסקי הוא רק תוספת למי שרוצה, והוא לא בא במקום שום דבר.
        </p>
      </div>
    </section>
  );
}
