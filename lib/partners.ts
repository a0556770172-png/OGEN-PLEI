import { createAdminSupabase } from "./supabase/admin";

// אפליקציות שיתופיות: אפליקציה פרטית בבעלות משותפת של שני משתמשים (apps.developer_id = הבעלים
// שהעלה, apps.partner_id = השותף). ראו supabase/migrations/0084_shared_apps.sql.
//   * שני השותפים שווים: שניהם יכולים לערוך, להעלות גרסאות, להשהות הורדה ולענות לתגובות.
//   * כל המוניטין שהאפליקציה צוברת מתחלק ביניהם שווה בשווה (העלאה, הורדות, לייקים).
//   * בכל מקום שמוצג שם המפתח מוצגים שני השמות (appDeveloperLabel).

export type AppHolders = { developer_id: string; partner_id?: string | null };

// כל מי ששייך לאפליקציה: הבעלים, ואם יש - גם השותף.
export function holdersOf(app: AppHolders): string[] {
  return app.partner_id ? [app.developer_id, app.partner_id] : [app.developer_id];
}

// האם המשתמש הוא הבעלים או השותף של האפליקציה (בלי קשר לצוות).
export function isAppHolder(app: AppHolders, userId: string | null | undefined): boolean {
  return !!userId && (app.developer_id === userId || app.partner_id === userId);
}

// שם המפתח לתצוגה: "דוד" או "דוד ו-משה" כשהאפליקציה שיתופית.
export function appDeveloperLabel(app: { developer?: { username?: string | null } | null; partner?: { username?: string | null } | null }, fallback = "מפתח"): string {
  const dev = app.developer?.username || fallback;
  return app.partner?.username ? `${dev} ו-${app.partner.username}` : dev;
}

// חלוקת סכום שווה בשווה בין בעלי האפליקציה. כשהסכום אי-זוגי העודף (נקודה אחת) הולך לבעלים.
export function splitEqually(total: number, holders: string[]): { profileId: string; amount: number }[] {
  if (holders.length <= 1) return holders.map((profileId) => ({ profileId, amount: total }));
  const half = Math.trunc(total / 2);
  const rest = total - half;
  return [
    { profileId: holders[0], amount: rest },
    { profileId: holders[1], amount: half }
  ];
}

// לייק הוא נקודה אחת - אי אפשר לחלק אותה, ולכן כל לייק נזקף לאחד השותפים. הבחירה קבועה לפי
// המזהה של מי שנתן את הלייק (אותה בחירה בלייק ובביטולו, ובלי תלות בסדר השותפים), וכך הלייקים
// מתחלקים בערך חצי-חצי. מי שהוא עצמו שותף באפליקציה לא יכול לזכות את עצמו - הלייק (שניתן
// לפני השותפות) נזקף לשותף השני. אם אין למי לזקוף (בעלים יחיד שנתן לייק לעצמו) - null.
export function likeRecipient(holders: string[], likerId: string): string | null {
  const eligible = holders.filter((h) => h !== likerId);
  if (eligible.length === 0) return null;
  if (eligible.length === 1) return eligible[0];
  const sorted = [...eligible].sort();
  const nibble = parseInt(likerId.replace(/-/g, "").slice(-2), 16);
  return sorted[(Number.isFinite(nibble) ? nibble : 0) % sorted.length];
}

// מוצא משתמש לפי שם משתמש (בלי תלות באותיות גדולות/קטנות) ובודק שהוא יכול להיות שותף:
// חייב להיות מפתח (או מנהל), לא חסום, ולא אותו משתמש כמו הבעלים.
export async function resolvePartner(username: string, ownerId: string): Promise<{ id: string; username: string } | { error: string }> {
  const clean = (username ?? "").trim();
  if (!clean) return { error: "יש להזין שם משתמש של השותף" };
  const admin = createAdminSupabase();
  const escaped = clean.replace(/[\%_]/g, (c) => `\${c}`);
  const { data: p } = await admin.from("profiles").select("id, username, role, banned").ilike("username", escaped).limit(1).maybeSingle();
  if (!p) return { error: `לא נמצא משתמש בשם "${clean}"` };
  if (p.id === ownerId) return { error: "אי אפשר לבחור את עצמך כשותף" };
  if (p.banned) return { error: `${p.username} חסום ולא יכול להיות שותף` };
  if (p.role !== "developer" && p.role !== "admin") {
    return { error: `${p.username} הוא משתמש רגיל ולא מפתח - שותף חייב להיות חשבון מפתח (אפשר להירשם כמפתח מהפרופיל)` };
  }
  return { id: p.id, username: p.username };
}
