import { PAYMENTS } from "@/lib/constants";

// בדיקות קלט של המסלול העסקי - פונקציות טהורות.
export function cleanEmail(value: unknown): string | null {
  const v = typeof value === "string" ? value.trim() : "";
  return v.length <= 200 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v) ? v : null;
}

// טלפון ישראלי (גם עם 972+) או בינלאומי שמתחיל ב-+. נשמר בלי רווחים ומקפים.
export function cleanPhone(value: unknown): string | null {
  const v = typeof value === "string" ? value.replace(/[\s().-]/g, "") : "";
  if (/^\+?972[2-9]\d{7,8}$/.test(v)) return "0" + v.replace(/^\+?972/, "");
  return /^0[2-9]\d{7,8}$/.test(v) || /^\+[1-9]\d{7,14}$/.test(v) ? v : null;
}

export function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function cleanPriceCents(value: unknown): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n >= PAYMENTS.minPriceCents && n <= PAYMENTS.maxPriceCents ? n : null;
}

export const PRICE_ERROR = `המחיר חייב להיות בין ${PAYMENTS.minPriceCents / 100}$ ל-${PAYMENTS.maxPriceCents / 100}$`;

// מפתח אחד בכל שורה, בלי כפילויות. שורות קצרות או ארוכות מדי נדחות.
export function cleanKeys(value: unknown): string[] {
  const lines = Array.isArray(value) ? value : typeof value === "string" ? value.split(/\r?\n/) : [];
  const out = new Set<string>();
  for (const line of lines) {
    const k = typeof line === "string" ? line.trim() : "";
    if (k.length >= 4 && k.length <= 200) out.add(k);
    if (out.size >= PAYMENTS.maxKeysPerUpload) break;
  }
  return [...out];
}

export const DELIVERY_TYPES = ["file", "key", "contact"] as const;
export type DeliveryType = (typeof DELIVERY_TYPES)[number];
