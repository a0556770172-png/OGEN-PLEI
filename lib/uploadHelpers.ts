"use client";

// עוזר משותף להעלאת קובץ ישירות ל-Cloudflare R2 דרך Presigned URL.
// משמש גם בהעלאת אפליקציה חדשה וגם בהעלאת גרסה חדשה לאפליקציה קיימת.
// משתמשים ב-XMLHttpRequest (ולא fetch) כי רק הוא מדווח על התקדמות שליחה אמיתית.
// onProgress מקבל את מספר הבייטים שכבר נשלחו מהקובץ הזה.
export function putToR2(url: string, file: File, onProgress?: (loaded: number) => void): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url, true);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(file.size);
        resolve();
      } else {
        reject(new Error(`העלאת הקובץ נכשלה (קוד ${xhr.status}). בדקו שהדלי וההרשאות ב-R2 מוגדרים נכון.`));
      }
    };
    // דפדפן שחוסם בקשת PUT ישירה ל-R2 (בד"כ עקב חוסר הגדרת CORS על הדלי) זורק שגיאת "Failed to fetch"
    xhr.onerror = () =>
      reject(
        new Error(
          "ההעלאה לשרת האחסון נכשלה (Failed to fetch) — לרוב זה קורה כי לדלי ה-R2 חסרה מדיניות CORS. יש להגדיר CORS Policy בדלי ב-Cloudflare (ראו README, סעיף פתרון תקלות) ולנסות שוב."
        )
      );
    xhr.onabort = () => reject(new Error("ההעלאה בוטלה"));
    xhr.send(file);
  });
}

// סוגי הקבצים שהשרת יודע לחלץ מהם אייקון (lib/icon): אנדרואיד, תוכנות ווינדוס, ו-ZIP שמכיל תוכנה.
export const AUTO_ICON_FILE = /\.(apk|apks|xapk|apkm|exe|msi|msix|msixbundle|appx|appxbundle|zip)$/i;

// טקסט הסבר קריא-אדם לקוד הסיבה שמחזיר /api/apps/extract-icon כשלא הצליח לחלץ אייקון.
export function extractIconFailureReason(reason?: string): string | null {
  switch (reason) {
    case "no-icon-found":
      return "בתוך הקובץ אין אייקון.";
    case "unsupported-file":
      return "מסוג הקובץ הזה אי אפשר לחלץ אייקון.";
    case "icon-upload-failed":
      return "האייקון חולץ אך העלאתו לאחסון נכשלה.";
    case "parse-error":
      return "לא הצלחנו לקרוא את הקובץ (ייתכן שהוא פגום).";
    case "file-missing":
      return "הקובץ לא נמצא באחסון.";
    case "timeout":
      return "חילוץ האייקון לקח יותר מדי זמן.";
    default:
      return reason ? "חילוץ האייקון נכשל מסיבה לא ידועה." : null;
  }
}
