import Link from "next/link";
import { Briefcase, ChevronLeft } from "lucide-react";

// הכניסה למסלול העסקי בראש הפרופיל. מוצג רק כשהמסלול גלוי למשתמש.
export default function BusinessEntry({ isBusiness, isProMax }: { isBusiness: boolean; isProMax: boolean }) {
  return (
    <Link href="/business" className="biz-hero group flex flex-col gap-4 rounded-2xl border border-gold/40 p-5 transition hover:border-gold sm:flex-row sm:items-center">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gold/20 text-gold">
        <Briefcase className="h-6 w-6" />
      </span>
      <span className="flex-1">
        <span className="block text-lg font-black text-white">{isBusiness ? "החשבון העסקי שלי" : "להרוויח כסף מהאפליקציות שלך"}</span>
        <span className="block text-sm text-gray-400">
          {isBusiness
            ? "מכירות, יתרה, מפתחות והעלאת אפליקציה בתשלום"
            : isProMax
              ? "יש לך PRO MAX, אז אפשר לפתוח חשבון עסקי עכשיו"
              : "המסלול העסקי פתוח למפתחים עם PRO MAX. כל הפרטים כאן"}
        </span>
      </span>
      <span className="biz-btn text-sm">
        {isBusiness ? "כניסה לחשבון" : "לפרטים"} <ChevronLeft className="h-4 w-4" />
      </span>
    </Link>
  );
}
