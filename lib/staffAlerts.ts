// משותף לשרת ולדפדפן: סוגי התראות, רמות דחיפות ובניית נוסח ה-SMS.
export const STAFF_ALERT_CATEGORIES = {
  site_down: "האתר לא עובד / איטי",
  bug: "תקלה בכפתור או בעמוד",
  abuse: "משתמש בעייתי / הטרדה",
  content: "תוכן לא ראוי שצריך טיפול",
  security: "חשד לפריצה / אבטחה",
  other: "אחר"
} as const;
export type StaffAlertCategory = keyof typeof STAFF_ALERT_CATEGORIES;

export const STAFF_ALERT_URGENCY = {
  normal: "רגיל",
  high: "דחוף",
  critical: "דחוף מאוד"
} as const;
export type StaffAlertUrgency = keyof typeof STAFF_ALERT_URGENCY;

// אורך ההודעה שחבר הצוות כותב. יחד עם הכותרת ה-SMS מגיע לכ-5 חלקים לכל היותר (יחידת SMS לכל חלק).
export const STAFF_ALERT_MAX_CHARS = 280;
export const SMS_PART_CHARS = 70;

export function buildAlertSms(p: { senderName: string; category: StaffAlertCategory; urgency: StaffAlertUrgency; message: string }) {
  const head = p.urgency === "normal" ? "התראה מעוגן פליי" : `${STAFF_ALERT_URGENCY[p.urgency]}! התראה מעוגן פליי`;
  return `${head}\nמאת: ${p.senderName}\nנושא: ${STAFF_ALERT_CATEGORIES[p.category]}\n${p.message.trim()}`;
}

export function smsPartsFor(text: string) {
  return Math.max(1, Math.ceil([...text].length / SMS_PART_CHARS));
}

export interface StaffAlertRow {
  id: string;
  sender_id: string;
  category: StaffAlertCategory;
  urgency: StaffAlertUrgency;
  message: string;
  sms_status: "pending" | "sent" | "failed" | "skipped";
  sms_error: string | null;
  sms_units: number | null;
  handled_at: string | null;
  admin_note: string | null;
  created_at: string;
  sender?: { id: string; username: string; role: string; is_moderator: boolean } | null;
}
