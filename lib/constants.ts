export const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "e0556770172@gmail.com").toLowerCase();

// עדכון: המכסה לחשבון מפתח רגיל הועלתה מ-5 ל-10 אפליקציות/תוכנות, כדי שתתאים לחוקי האתר
// הרשמיים (ראו app/site-rules/page.tsx) - אלה בדיוק המספרים שמוצגים שם למשתמשים.
export const LIMITS = {
  free: { maxApps: 10, maxFileMb: 30, maxScreenshots: 8 },
  pro: { maxApps: 50, maxFileMb: 100, maxScreenshots: 8 },
  proMax: { maxApps: 100, maxFileMb: 300, maxScreenshots: 15 }
};

// מסלול PRO MAX - ראו lib/proMax.ts ו-supabase/migrations/0085_pro_max.sql.
// הוא שכבה מעל PRO: מי שמקבל אותו מסומן גם is_pro, ולכן כל יתרונות ה-PRO חלים עליו.
export const PRO_MAX = {
  // כמה הורדות "מזכות" מאפליקציות פרטיות (לא מהצעות ציבוריות) נדרשות לקבלה אוטומטית.
  downloads: 5000,
  // כמה הורדות של אותו משתמש לאותה אפליקציה נספרות. הורדות של המפתח/השותף עצמו לא נספרות.
  perUserCap: 2,
  // העלאה חריגה אחת של קובץ פרטי עד הגודל הזה, פעם בכל תקופה (בימים).
  bigUploadMb: 1024,
  bigUploadEveryDays: 30
};

// מסלול עסקי - ראו lib/business/* ו-supabase/migrations/0096_business_usd_kofi.sql.
export const PAYMENTS = {
  // חלק האתר - מהמחיר המלא ששולם. עמלות התשלום (PayPal / Ko-fi) על המפתח.
  siteSharePercent: 15,
  // טווח מחיר בסנטים: 2$ עד 500$.
  minPriceCents: 200,
  maxPriceCents: 50000,
  // אפליקציה בתשלום שלא נקנתה כל כך הרבה ימים - המנהל מקבל התראה ומחליט אם להקפיא (lib/business/unsold.ts).
  unsoldAlertDays: 30,
  // העברה בנקאית (במקום PayPal) - רק מיתרה של 250 ₪ ומעלה.
  bankMinIls: 250,
  // תוקף קוד תשלום של רכישה, בימים.
  orderCodeDays: 7,
  // כמה שעות המנהל יכול לבדוק לפני שה-AI בודק.
  aiReviewAfterHours: 1,
  maxKeysPerUpload: 5000,
  // גודל קובץ מרבי לאפליקציה או תוכנה בתשלום. שאר המסלולים - לפי LIMITS.
  maxFileMb: 2048
};

// תרומה ל-Ko-fi שמעניקה PRO MAX (קוד חד-פעמי בהודעה). ראו app/api/kofi/webhook.
export const KOFI = {
  url: "https://ko-fi.com/aishivsheramlumad",
  // מחיר PRO MAX בתרומה חד-פעמית (דולר).
  minAmountUsd: 5,
  currency: "USD",
  // זמן תוקף קוד התרומה.
  codeValidDays: 7
};

export type PlanFlags = { is_pro?: boolean | null; is_pro_max?: boolean | null };

export function planFor(p: PlanFlags | null | undefined) {
  return p?.is_pro_max ? LIMITS.proMax : p?.is_pro ? LIMITS.pro : LIMITS.free;
}

export function planName(p: PlanFlags | null | undefined) {
  return p?.is_pro_max ? "PRO MAX" : p?.is_pro ? "PRO" : "רגיל";
}

// מתי תתפנה ההעלאה החודשית הגדולה הבאה. null = זמינה עכשיו.
export function nextBigUploadDate(usedAt: string | null | undefined): Date | null {
  if (!usedAt) return null;
  const next = new Date(new Date(usedAt).getTime() + PRO_MAX.bigUploadEveryDays * 24 * 60 * 60 * 1000);
  return next.getTime() > Date.now() ? next : null;
}

export function bigUploadAvailable(p: PlanFlags & { pro_max_big_upload_used_at?: string | null }) {
  return !!p.is_pro_max && !nextBigUploadDate(p.pro_max_big_upload_used_at);
}

// מכסת גודל קובץ להעלאת "הצעת אפליקציה" ציבורית (app/api/suggestions/upload-init) -
// נפרד מ-LIMITS כי הצעה ציבורית לא נספרת במכסת האפליקציות של המשתמש בכלל.
export const MAX_SUGGESTION_MB = 200;

// הקטגוריות עברו לטבלת categories ב-DB (ניתנות לניהול מהאדמין) - ראו lib/categories.ts
// ואת ה-API הציבורי ב-app/api/categories/route.ts. הרשימה הקבועה הוסרה מכאן בכוונה.

// מערכת הפניות (Referral) - ראו lib/referral.ts, supabase/migrations/0034_referrals.sql.
// כל משתמש משתף קישור ?ref=<שם המשתמש שלו>. חבר חדש שנרשם דרכו ומאמת מייל מזכה את המפנה.
export const REFERRAL = {
  // מוניטין למפנה על כל חבר חדש שנרשם דרך הקישור שלו ואימת מייל.
  referrerPoints: 25,
  // בונוס מוניטין למצטרף עצמו (פעם אחת).
  joinerPoints: 10,
  // גודל (MB) של קרדיט חריגת ההעלאה שהמפנה מקבל על כל הפניה מוצלחת (נצבר).
  sizeOverrideMb: 150,
  // מקסימום הפניות מתוגמלות ב-24 שעות מתגלגלות. מעבר לזה החבר נרשם רגיל אך אף אחד לא מקבל תגמול.
  dailyRewardCap: 5
};

export const DEVELOPER_TERMS = [
  "חשבון מפתח רגיל מוגבל להעלאה של עד 10 אפליקציות/תוכנות בלבד.",
  "כל אפליקציה או תוכנה מוגבלת לגודל קובץ של עד 30MB (בחשבון PRO — עד 100MB ועד 50 אפליקציות/תוכנות; בחשבון PRO MAX — עד 300MB ועד 100 אפליקציות/תוכנות).",
  "כל אפליקציה ותוכנה עוברת בדיקה ידנית של הנהלת האתר לפני שהיא מתפרסמת בחנות.",
  "חל איסור חמור להעלות אפליקציה או תוכנה המכילה תמונות שאינן צנועות או תוכן שאינו הולם לציבור החרדי, בכל דרך וצורה שהיא — בין אם בממשק, בתיאור, בסמל או בכל מקום אחר. במקרה של ספק, הקנה המידה הוא האם התוכן היה מאושר לפרסום באתר 'נטפרי' אם לאו.",
  "העלאת אפליקציה או תוכנה שאינה עומדת בקריטריונים תוביל לחסימת החשבון לצמיתות, ללא אפשרות לערער על ההחלטה.",
  "כל הזכויות שמורות לבעלי האתר עוגן פליי."
];
