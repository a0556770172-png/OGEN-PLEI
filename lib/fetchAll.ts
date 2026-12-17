// PostgREST מחזיר לכל היותר 1000 שורות לשאילתה אחת - גם בלי limit בקוד, ובלי שום שגיאה. כל
// שאילתה שאמורה להחזיר "הכול" (כל המשתמשים, כל המנויים, כל ההודעות...) נחתכת שם בשקט.
// fetchAll מדפדף עד עמוד לא מלא. הבונה מקבל from/to ומחזיר שאילתה עם .range(from, to); המיון
// שלה חייב להסתיים בעמודה ייחודית (בד"כ id), אחרת שורות עלולות לדלג/להיכפל בין העמודים.
export const PAGE_ROWS = 1000;

export async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: unknown; error?: unknown }>
): Promise<{ data: T[]; error: unknown }> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE_ROWS) {
    const { data, error } = await build(from, from + PAGE_ROWS - 1);
    if (error) return { data: all, error };
    const rows = (data ?? []) as T[];
    all.push(...rows);
    if (rows.length < PAGE_ROWS) break;
  }
  return { data: all, error: null };
}
