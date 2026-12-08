import type { CheckoutRequest, PaymentEvent, PaymentProvider } from "./provider";

// אדפטר ל-Grow (לשעבר משולם). מבוסס על התיעוד הרשמי developers.grow.business:
//   * createPaymentProcess - POST בצד שרת בלבד, multipart/form-data, בלי תווים מיוחדים בשדות.
//   * webhook - Grow לא מתעד חתימה. לכן הכתובת כוללת טוקן סודי בנתיב, ונבדקים גם הסכום
//     והתיאור שנשלחו בבקשה המקורית (התיאור מכיל את מזהה ההזמנה).
// הערות שחייבים לאמת מול Grow לפני פרודקשן (ראו הודעה לתמיכה):
//   * שם שדה כתובת התשלום בתשובה (כאן: data.paymentUrl) ומזהה התהליך (data.processId).
//   * כתובת הפרודקשן (GROW_API_BASE), וההרשאה להפעלת webhooks.
//   * עמלה: Grow לא שולח סכום עמלה ב-webhook. העמלה כאן היא הערכה לפי GROW_FEE_BPS / GROW_FEE_FIXED_AGOROT.

type GrowConfig = {
  apiBase: string;
  userId: string;
  pageCode: string;
  feeBps: number;
  feeFixedAgorot: number;
};

export function growConfigFromEnv(): GrowConfig | null {
  const apiBase = process.env.GROW_API_BASE;
  const userId = process.env.GROW_USER_ID;
  const pageCode = process.env.GROW_PAGE_CODE;
  if (!apiBase || !userId || !pageCode) return null;
  return {
    apiBase: apiBase.replace(/\/+$/, ""),
    userId,
    pageCode,
    feeBps: Number(process.env.GROW_FEE_BPS ?? 100),
    feeFixedAgorot: Number(process.env.GROW_FEE_FIXED_AGOROT ?? 0)
  };
}

// תיאור בלי תווים מיוחדים: אותיות (כולל עברית), ספרות ורווחים בלבד.
function cleanText(s: string, max = 60): string {
  return s.replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim().slice(0, max);
}

// מזהה ההזמנה בתיאור: OGEN + 32 ספרות hex (בלי מקפים), כדי שאפשר לשחזר ממנו את ה-UUID.
export function orderRefFromUuid(uuid: string): string {
  return "OGEN" + uuid.replace(/-/g, "").toLowerCase();
}
export function uuidFromOrderRef(ref: string): string | null {
  const m = ref.trim().match(/^OGEN([0-9a-f]{32})$/i);
  if (!m) return null;
  const h = m[1].toLowerCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function estimateFeeAgorot(amountAgorot: number, cfg: Pick<GrowConfig, "feeBps" | "feeFixedAgorot">): number {
  return Math.round((amountAgorot * cfg.feeBps) / 10000) + cfg.feeFixedAgorot;
}

export function createGrowProvider(cfg: GrowConfig, webhookToken: string, siteUrl: string): PaymentProvider {
  return {
    name: "grow",

    async createCheckout(req: CheckoutRequest) {
      const form = new FormData();
      form.append("pageCode", cfg.pageCode);
      form.append("userId", cfg.userId);
      form.append("chargeType", "1");
      form.append("sum", (req.amountAgorot / 100).toFixed(2));
      form.append("successUrl", req.returnUrl);
      form.append("cancelUrl", req.returnUrl);
      form.append("description", cleanText(orderRefFromUuid(req.orderId), 60));
      form.append("pageField[fullName]", cleanText(req.buyerFullName, 60));
      form.append("pageField[phone]", req.buyerPhone.replace(/\D/g, ""));
      form.append("saveCardToken", "0");
      form.append("notifyUrl", `${siteUrl}/api/payments/webhook/${webhookToken}`);

      const res = await fetch(`${cfg.apiBase}/createPaymentProcess`, { method: "POST", body: form, cache: "no-store" });
      const json = (await res.json().catch(() => null)) as any;
      const url = json?.data?.paymentUrl;
      const providerRef = json?.data?.processId;
      if (!res.ok || typeof url !== "string" || providerRef == null) {
        throw new Error("Grow: unexpected createPaymentProcess response");
      }
      return { url, providerRef: String(providerRef) };
    },

    async parseWebhook(request: Request): Promise<PaymentEvent | null> {
      const ct = request.headers.get("content-type") || "";
      let p: Record<string, any> = {};
      if (ct.includes("application/json")) {
        p = (await request.json().catch(() => ({}))) as Record<string, any>;
      } else {
        const form = await request.formData().catch(() => null);
        if (form) for (const [k, v] of form.entries()) if (typeof v === "string") p[k] = v;
      }
      if (!p.transactionCode || !p.paymentDesc) throw new Error("Grow: webhook without transaction data");
      if (process.env.GROW_WEBHOOK_KEY && p.webhookKey !== process.env.GROW_WEBHOOK_KEY) {
        throw new Error("Grow: webhook key mismatch");
      }
      const orderId = uuidFromOrderRef(String(p.paymentDesc));
      if (!orderId) return null;

      const amountAgorot = Math.round(Number(p.paymentSum) * 100);
      if (!Number.isFinite(amountAgorot) || amountAgorot <= 0) throw new Error("Grow: bad payment sum");
      return {
        type: "paid",
        orderId,
        providerRef: String(p.transactionCode),
        providerFeeAgorot: estimateFeeAgorot(amountAgorot, cfg),
        amountAgorot
      };
    }
  };
}
