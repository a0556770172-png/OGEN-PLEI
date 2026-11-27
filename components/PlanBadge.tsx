import { Crown, Gem } from "lucide-react";

type Plan = { isPro?: boolean | null; isProMax?: boolean | null };

// סימון המסלול ליד שם משתמש: יהלום סגול ל-PRO MAX, כתר זהב ל-PRO.
export function PlanIcon({ isPro, isProMax, className = "h-3.5 w-3.5" }: Plan & { className?: string }) {
  if (isProMax) return <Gem className={`${className} text-purple-400`} aria-label="PRO MAX" />;
  if (isPro) return <Crown className={`${className} text-gold`} aria-label="PRO" />;
  return null;
}

// תגית מלאה (אייקון + שם המסלול).
export function PlanBadge({ isPro, isProMax, small = false }: Plan & { small?: boolean }) {
  if (!isPro && !isProMax) return null;
  const size = small ? "px-2 py-0.5" : "px-3 py-1";
  const tone = isProMax ? "bg-purple-500/15 text-purple-400" : "bg-gold/15 text-gold";
  const Icon = isProMax ? Gem : Crown;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full text-xs font-bold ${size} ${tone}`}>
      <Icon className={small ? "h-3 w-3" : "h-3.5 w-3.5"} /> {isProMax ? "PRO MAX" : "PRO"}
    </span>
  );
}
