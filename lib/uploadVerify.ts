import { createAdminSupabase } from "./supabase/admin";
import { deleteObject, objectSize, BUCKETS } from "./r2";

// אימות קובץ אפליקציה בשלב ה-finalize: לא סומכים על מה שהדפדפן מדווח.
//   1. המפתח חייב להיות כזה ש-upload-init יוצר בתיקייה של מי שמורשה, ולא קובץ שכבר בשימוש.
//   2. הגודל נבדק מול הקובץ שנשמר בפועל באחסון. קובץ חורג נדחה ונמחק.

// מפתח כמו ש-upload-init יוצר: <prefix><שם קובץ נקי>, בלי תיקיות נוספות.
export function isOwnUploadKey(key: unknown, prefix: string): key is string {
  return typeof key === "string" && key.startsWith(prefix) && /^[a-zA-Z0-9.\-_]+$/.test(key.slice(prefix.length));
}

// גודל שהלקוח מצהיר עליו בבקשת קישור העלאה - מספר שלם חיובי בלבד.
export function isDeclaredSize(size: unknown): size is number {
  return typeof size === "number" && Number.isSafeInteger(size) && size > 0;
}

// קובץ שכבר משויך לאפליקציה, לגרסה ממתינה או להצעה - אסור להשתמש בו שוב (וגם לא למחוק אותו).
async function isFileKeyInUse(key: string): Promise<boolean> {
  const admin = createAdminSupabase();
  const results = await Promise.all(
    ["apps", "app_version_proposals", "app_suggestions"].map((table) =>
      admin.from(table).select("id", { count: "exact", head: true }).eq("file_key", key)
    )
  );
  // אם אי אפשר לבדוק - עוצרים, כדי לא למחוק בטעות קובץ חי
  const failed = results.find((r) => r.error);
  if (failed) throw new Error(failed.error!.message);
  return results.some((r) => (r.count ?? 0) > 0);
}

// maxMb = null: בלי הגבלת גודל (חלון "העלאה ציבורית ללא הגבלה").
export async function verifyUploadedFile({
  key,
  prefix,
  maxMb
}: {
  key: unknown;
  prefix: string;
  maxMb: number | null;
}): Promise<{ key: string; size: number } | { error: string; status: number }> {
  if (!isOwnUploadKey(key, prefix)) return { error: "אין הרשאה לקובץ הזה", status: 403 };

  let size: number | null;
  try {
    if (await isFileKeyInUse(key)) return { error: "הקובץ הזה כבר בשימוש - יש להעלות אותו מחדש", status: 400 };
    size = await objectSize(BUCKETS.apps, key);
  } catch (e) {
    console.error("upload verification failed", e);
    return { error: "לא הצלחנו לבדוק את הקובץ באחסון. נסו שוב בעוד רגע.", status: 502 };
  }
  if (!size) return { error: "הקובץ לא נמצא באחסון - יש להעלות אותו מחדש", status: 400 };

  if (maxMb !== null && size > maxMb * 1024 * 1024) {
    await deleteObject(BUCKETS.apps, key).catch(() => {});
    return { error: `גודל הקובץ חורג מהמותר (מקסימום ${maxMb}MB)`, status: 400 };
  }
  return { key, size };
}
