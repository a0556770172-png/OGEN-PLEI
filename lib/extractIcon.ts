import { createDownloadUrl, createUploadUrl, objectSize, BUCKETS } from "@/lib/r2";
import { extractFileIcon, httpSource } from "@/lib/icon";

export type ExtractIconResult =
  | { iconKey: string; appName?: string; versionName?: string; packageName?: string }
  | { iconKey: null; reason: string; detail?: string; packageName?: string };

// הקובץ לא מורד במלואו (קוראים ממנו רק את החלקים הדרושים), ולכן אין מגבלת גודל.
// תקרת הזמן קצרה מ-60 השניות של nginx, כדי שהדפדפן תמיד יקבל תשובה ברורה.
const TIMEOUT_MS = 50_000;

// לוגיקת חילוץ האייקון המשותפת - מנותקת מבדיקת הרשאות/בעלות על הקובץ, כדי שאפשר יהיה
// להשתמש בה גם מתוך זרימות שאינן "מפתח מעלה קובץ משלו" (אישור הצעת אפליקציה ע"י צוות,
// או חילוץ למפרע לאפליקציות ישנות) - הבדיקות האלה קורות בכל נתיב API בנפרד.
// packageOnly: רק קריאת שם החבילה (לכתובת הקריאה של האפליקציה) - בלי לחלץ/להעלות אייקון.
export async function extractIconFromUpload(fileKey: string, ownerId: string, packageOnly = false): Promise<ExtractIconResult> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<ExtractIconResult>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({ iconKey: null, reason: "timeout", detail: "חילוץ האייקון לקח יותר מדי זמן" });
    }, TIMEOUT_MS);
  });
  try {
    return await Promise.race([extract(fileKey, ownerId, controller.signal, packageOnly), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function extract(fileKey: string, ownerId: string, signal: AbortSignal, packageOnly: boolean): Promise<ExtractIconResult> {
  let stage = "open";
  let packageName: string | undefined;
  try {
    const size = await objectSize(BUCKETS.apps, fileKey);
    if (size === null) return { iconKey: null, reason: "file-missing", detail: "הקובץ לא נמצא באחסון" };

    stage = "parse";
    const url = await createDownloadUrl(BUCKETS.apps, fileKey);
    const info = await extractFileIcon(httpSource(url, size, signal), packageOnly);
    packageName = info.packageName;
    if (info.unsupported) return { iconKey: null, reason: "unsupported-file" };
    if (packageOnly) return { iconKey: null, reason: "package-only", packageName };
    if (!info.png) return { iconKey: null, reason: "no-icon-found", packageName };
    if (signal.aborted) return { iconKey: null, reason: "timeout", packageName };

    stage = "upload";
    const iconKey = `icons/${ownerId}/${crypto.randomUUID()}-auto-extracted.png`;
    const uploadUrl = await createUploadUrl(BUCKETS.assets, iconKey, "image/png");
    const putRes = await fetch(uploadUrl, {
      method: "PUT",
      body: new Uint8Array(info.png),
      headers: { "Content-Type": "image/png" },
      signal
    });
    if (!putRes.ok) {
      return { iconKey: null, reason: "icon-upload-failed", detail: `R2 PUT status ${putRes.status}`, packageName };
    }
    return { iconKey, appName: info.appName, versionName: info.versionName, packageName };
  } catch (err: any) {
    if (signal.aborted) return { iconKey: null, reason: "timeout", detail: "חילוץ האייקון לקח יותר מדי זמן", packageName };
    console.error(`[extract-icon] ${stage} ${fileKey}:`, err);
    return { iconKey: null, reason: "parse-error", detail: `[${stage}] ${String(err?.message || err)}`, packageName };
  }
}

// גרסה חדשה לאפליקציה שאין לה אייקון: מחלצים אחד מהקובץ החדש. כישלון לא עוצר את ההעלאה.
export async function iconForNewVersion(fileKey: string, ownerId: string): Promise<string | null> {
  const result = await extractIconFromUpload(fileKey, ownerId);
  return result.iconKey;
}
