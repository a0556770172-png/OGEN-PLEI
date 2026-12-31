import { createAdminSupabase } from "@/lib/supabase/admin";
import { AGREEMENT, AGREEMENT_VERSION, type Clause } from "./agreement";

export type CurrentAgreement = { version: number; clauses: Clause[]; requiredVersion: number };

// ההסכם שבתוקף: הגרסה האחרונה שנשמרה בלוח המנהל, ואם אין - הנוסח שבקוד.
// תקלה במסד נזרקת, כדי שאף אחד לא יחתום בטעות על נוסח ישן.
export async function getCurrentAgreement(): Promise<CurrentAgreement> {
  const admin = createAdminSupabase();
  const [latest, resign] = await Promise.all([
    admin.from("business_agreement_versions").select("version, clauses").order("version", { ascending: false }).limit(1),
    getRequiredVersion()
  ]);
  if (latest.error) throw new Error(latest.error.message);
  const row = latest.data?.[0];
  return row
    ? { version: row.version, clauses: row.clauses as Clause[], requiredVersion: resign }
    : { version: AGREEMENT_VERSION, clauses: AGREEMENT, requiredVersion: resign };
}

// הגרסה המוקדמת ביותר שחתימה עליה עדיין תקפה.
export async function getRequiredVersion(): Promise<number> {
  const { data, error } = await createAdminSupabase()
    .from("business_agreement_versions")
    .select("version")
    .eq("requires_resign", true)
    .order("version", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  return data?.[0]?.version ?? AGREEMENT_VERSION;
}

const MAX_CLAUSES = 40;

// בדיקת קלט מהעורך. מחזיר הודעת שגיאה בעברית, או את הסעיפים הנקיים.
export function cleanClauses(value: unknown): { clauses: Clause[] } | { error: string } {
  if (!Array.isArray(value) || value.length === 0) return { error: "בהסכם חייב להיות לפחות סעיף אחד" };
  if (value.length > MAX_CLAUSES) return { error: `אפשר עד ${MAX_CLAUSES} סעיפים` };
  const clauses: Clause[] = [];
  const ids = new Set<string>();
  for (const [i, c] of value.entries()) {
    const id = typeof c?.id === "string" ? c.id : "";
    const title = typeof c?.title === "string" ? c.title.trim() : "";
    const text = typeof c?.text === "string" ? c.text.trim() : "";
    if (!/^[a-z0-9-]{1,40}$/.test(id) || ids.has(id)) return { error: `סעיף ${i + 1} לא תקין, רעננו את הדף` };
    if (!title || !text) return { error: `בסעיף ${i + 1} חסרים כותרת או נוסח` };
    if (title.length > 150 || text.length > 5000) return { error: `סעיף ${i + 1} ארוך מדי` };
    ids.add(id);
    clauses.push({ id, title, text });
  }
  return { clauses };
}
