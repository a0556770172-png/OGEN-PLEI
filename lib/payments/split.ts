import { PAYMENTS } from "@/lib/constants";

// חלוקת מכירה. כל הסכומים באגורות (מספרים שלמים).
//   נטו  = ברוטו - עמלת חברת הסליקה
//   אתר  = 35% מהנטו (מעוגל כלפי מטה)
//   מאגר המפתח = השאר מהנטו
// כשיש שותף, מאגר המפתח מתחלק שווה בשווה; השארית (אגורה אחת אם יש) הולכת למפתח המקורי.
// הפונקציה טהורה - אין בה גישה לבסיס נתונים, לכן קל לבדוק אותה.
export type SaleSplit = {
  grossAgorot: number;
  providerFeeAgorot: number;
  netAgorot: number;
  siteShareAgorot: number;
  developerPoolAgorot: number;
  // מי מקבל כמה מהמאגר: [{ kind: "developer" | "partner", amountAgorot }]
  payouts: { kind: "developer" | "partner"; amountAgorot: number }[];
};

export function splitSale(grossAgorot: number, providerFeeAgorot: number, hasPartner: boolean): SaleSplit {
  if (!Number.isInteger(grossAgorot) || grossAgorot <= 0) throw new Error("invalid gross amount");
  if (!Number.isInteger(providerFeeAgorot) || providerFeeAgorot < 0) throw new Error("invalid provider fee");
  const netAgorot = grossAgorot - providerFeeAgorot;
  if (netAgorot < 0) throw new Error("provider fee larger than gross");

  const siteShareAgorot = Math.floor((netAgorot * PAYMENTS.siteSharePercent) / 100);
  const developerPoolAgorot = netAgorot - siteShareAgorot;

  const payouts: SaleSplit["payouts"] = [];
  if (hasPartner) {
    const partnerAmount = Math.floor(developerPoolAgorot / 2);
    payouts.push({ kind: "developer", amountAgorot: developerPoolAgorot - partnerAmount });
    payouts.push({ kind: "partner", amountAgorot: partnerAmount });
  } else {
    payouts.push({ kind: "developer", amountAgorot: developerPoolAgorot });
  }

  return { grossAgorot, providerFeeAgorot, netAgorot, siteShareAgorot, developerPoolAgorot, payouts };
}
