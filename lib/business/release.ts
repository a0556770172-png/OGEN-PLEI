// טקסטים של כפתור "פתיחה לכולם" (מופיע בטאב "מסלול עסקי" ובהגדרות האתר).
export const BUSINESS_RELEASE_CONFIRM =
  "לפתוח את המסלול העסקי לכל המשתמשים? כולם יקבלו על זה התראה בפעמון. ההתראה נשלחת פעם אחת, ואי אפשר לבטל אותה.";

export function businessReleaseMessage(result: { notified?: number | null }): string {
  if (typeof result.notified !== "number") return "המסלול פתוח לכולם, אבל שליחת ההתראה נכשלה. אפשר להסתיר ולפתוח שוב כדי לנסות מחדש.";
  if (result.notified === 0) return "המסלול פתוח לכולם. ההתראה כבר נשלחה בפעם הקודמת, ולכן לא נשלחה שוב.";
  return `המסלול פתוח לכולם. ${result.notified.toLocaleString("he-IL")} משתמשים קיבלו התראה בפעמון.`;
}
