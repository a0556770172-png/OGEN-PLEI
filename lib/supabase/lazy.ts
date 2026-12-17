"use client";
import type { SupabaseClient } from "@supabase/supabase-js";

// ספריית Supabase לדפדפן שוקלת כ-245KB של JavaScript. קודם היא נטענה בכל עמוד באתר (דרך התפריט
// ושערי החוקים), גם לאורח שלא מחובר בכלל. עכשיו היא נטענת רק כשבאמת צריך אותה: למשתמש מחובר
// (יש עוגיית התחברות), או בפעולה כמו התנתקות. אורח לא מוריד אותה בכלל.
let loading: Promise<SupabaseClient> | null = null;

export function getBrowserSupabase(): Promise<SupabaseClient> {
  if (!loading) {
    loading = import("./client").then((m) => m.createClient() as unknown as SupabaseClient);
    loading.catch(() => {
      loading = null;
    });
  }
  return loading;
}

// עוגיית ההתחברות (sb-ogenplay-auth-token, לפעמים מפוצלת ל-.0/.1) קריאה מ-JavaScript - הספרייה
// עצמה שומרת אותה כך. בלי העוגייה אין סשן, ואין צורך לטעון את הספרייה כדי לגלות זאת.
export function hasAuthCookie(): boolean {
  if (typeof document === "undefined") return false;
  return /(?:^|;\s*)sb-ogenplay-auth-token(?:\.\d+)?=/.test(document.cookie);
}
