import { PAYMENTS } from "@/lib/constants";

// חלוקת מכירה. כל הסכומים בסנטים (מספרים שלמים).
//   אתר  = 15% מהסכום המלא ששולם (מעוגל כלפי מטה)
//   מפתח = הסכום פחות 15% ופחות עמלת התשלום
// כשיש שותף, חלק המפתח מתחלק שווה בשווה; הסנט העודף הולך למפתח המקורי.
// פונקציות טהורות - בלי גישה לבסיס הנתונים, כדי שקל לבדוק אותן.
export type SaleSplit = {
  grossCents: number;
  feeCents: number;
  siteShareCents: number;
  developerCents: number;
  partnerCents: number;
};

export function estimateFeeCents(grossCents: number, percent: number, fixedCents: number): number {
  return Math.max(0, Math.round((grossCents * percent) / 100) + Math.round(fixedCents));
}

export function splitSale(grossCents: number, feeCents: number, hasPartner: boolean): SaleSplit {
  if (!Number.isInteger(grossCents) || grossCents <= 0) throw new Error("invalid gross amount");
  if (!Number.isInteger(feeCents) || feeCents < 0) throw new Error("invalid fee");
  const siteShareCents = Math.floor((grossCents * PAYMENTS.siteSharePercent) / 100);
  // עמלה חריגה לא יכולה להפוך את חלק המפתח לשלילי.
  const fee = Math.min(feeCents, grossCents - siteShareCents);
  const pool = grossCents - siteShareCents - fee;
  const partnerCents = hasPartner ? Math.floor(pool / 2) : 0;
  return { grossCents, feeCents: fee, siteShareCents, developerCents: pool - partnerCents, partnerCents };
}

export function usd(cents: number | null | undefined): string {
  if (cents == null) return "—";
  const sign = cents < 0 ? "-" : "";
  return `${sign}$${(Math.abs(cents) / 100).toFixed(2)}`;
}
