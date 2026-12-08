import { growConfigFromEnv, createGrowProvider } from "./grow";
import { SITE_URL } from "@/lib/siteUrl";

// ממשק לחברת הסליקה. האתר מדבר רק עם הממשק הזה.
// הספר המחובר כרגע: Grow (ראו lib/payments/grow.ts). בלי משתני הסביבה של Grow
// getPaymentProvider מחזיר null, והרכישה חסומה בהודעה ברורה (בלי חיוב מדומה).

export type CheckoutRequest = {
  orderId: string;
  amountAgorot: number;
  description: string;
  // Grow דורש שם מלא (לפחות שתי מילים) וטלפון נייד ישראלי. נשלחים לספק בלבד, לא נשמרים אצלנו.
  buyerFullName: string;
  buyerPhone: string;
  // לאן הקונה חוזר אחרי התשלום (עמוד האפליקציה).
  returnUrl: string;
};

export type PaymentEvent =
  | { type: "paid"; orderId: string; providerRef: string; providerFeeAgorot: number; amountAgorot: number }
  | { type: "failed"; orderId: string; providerRef: string }
  | { type: "refunded"; orderId: string; providerRef: string };

export interface PaymentProvider {
  readonly name: string;
  // יוצר דף תשלום מאובטח אצל הספר. מספר הכרטיס לא עובר דרך השרת שלנו.
  createCheckout(req: CheckoutRequest): Promise<{ url: string; providerRef: string }>;
  // מחזיר אירוע מה-webhook. null = אירוע שאינו רלוונטי. זורק שגיאה אם האירוע לא תקין או לא מאומת.
  parseWebhook(request: Request): Promise<PaymentEvent | null>;
}

export function getPaymentProvider(): PaymentProvider | null {
  const cfg = growConfigFromEnv();
  const webhookToken = process.env.GROW_WEBHOOK_TOKEN;
  if (!cfg || !webhookToken || webhookToken.length < 24) return null;
  return createGrowProvider(cfg, webhookToken, SITE_URL);
}
