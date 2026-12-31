import { createAdminSupabase } from "@/lib/supabase/admin";

// הגדרות פרטיות של המסלול העסקי (טבלת private_settings - שרת בלבד). המפתח של OpenRouter
// נשמר רק כאן ולעולם לא בקוד, כי המאגר ציבורי.
export const BUSINESS_KEYS = ["openrouter_api_key", "openrouter_model", "kofi_fee_percent", "kofi_fee_fixed_cents", "usd_ils_rate"] as const;

export const DEFAULT_AI_MODEL = "anthropic/claude-haiku-5.5";

export type BusinessSettings = {
  openrouterKey: string;
  model: string;
  // הערכת עמלת PayPal לכל מכירה (Ko-fi לא מדווח עמלה). ניתן לתקן לכל הזמנה בנפרד.
  feePercent: number;
  feeFixedCents: number;
  usdIlsRate: number;
};

export async function getBusinessSettings(): Promise<BusinessSettings> {
  const { data } = await createAdminSupabase()
    .from("private_settings")
    .select("key, value")
    .in("key", BUSINESS_KEYS as unknown as string[]);
  const m: Record<string, string> = Object.fromEntries((data ?? []).map((r: any) => [r.key, r.value]));
  const num = (v: string | undefined, fallback: number) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : fallback);
  return {
    openrouterKey: m.openrouter_api_key || process.env.OPENROUTER_API_KEY || "",
    model: m.openrouter_model || DEFAULT_AI_MODEL,
    feePercent: num(m.kofi_fee_percent, 4.01),
    feeFixedCents: num(m.kofi_fee_fixed_cents, 6),
    usdIlsRate: num(m.usd_ils_rate, 3.2)
  };
}
