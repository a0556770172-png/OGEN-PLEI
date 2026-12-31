// "moderator" נשאר בטיפוס מטעמי תאימות לאחור בלבד (שדה role ישן) - אין ליצור עוד ערך כזה.
// פיקוח מיוצג כעת דרך is_moderator, שמתווסף על גבי role (user/developer/admin) ולא מחליף אותו.
export type UserRole = "user" | "developer" | "admin" | "moderator";
export type AppStatus = "pending" | "approved" | "rejected" | "archived";
export type ProStatus = "none" | "requested" | "approved" | "rejected";

export interface Profile {
  id: string;
  email: string;
  username: string;
  role: UserRole;
  is_moderator: boolean;
  avatar_key: string | null;
  is_pro: boolean;
  pro_status: ProStatus;
  // מסלול PRO MAX (מיגרציה 0085). status: earned = לפי הורדות, granted = ניתן ע"י מנהל,
  // revoked = הוסר ע"י מנהל (לא יינתן שוב אוטומטית).
  is_pro_max: boolean;
  pro_max_status: "none" | "earned" | "granted" | "revoked";
  pro_max_big_upload_used_at: string | null;
  // חשבון עסקי (מיגרציה 0091) - נפתח רק ל-PRO MAX; מאפשר מחיר לאפליקציות.
  is_business: boolean;
  business_enabled_at: string | null;
  points: number;
  banned: boolean;
  ban_reason: string | null;
  ban_expires_at: string | null;
  banned_at: string | null;
  accepted_terms_at: string | null;
  last_seen_at: string | null;
  moderator_agreement_signed_at: string | null;
  notes: string | null;
  display_email: string | null;
  show_email_tag: boolean;
  // קישור לפרופיל של המשתמש בפורום "מתמחים טופ" (mitmachim.top) - מוצג בפרופיל הציבורי.
  mitmachim_url: string | null;
  can_like_override: boolean;
  can_comment_override: boolean;
  size_override_mb: number | null;
  unlimited_public_upload_until: string | null;
  can_send_attachments: boolean;
  // חסימת כתיבה בפורום (צוות) + חסימת בוט אוטומטית (זיהוי ניסיון מניפולציה, שעה).
  forum_banned: boolean;
  forum_ban_reason: string | null;
  bot_blocked_until: string | null;
  // חסימה ידנית וקבועה מהבוט (בניגוד ל-bot_blocked_until שהיא זמנית ואוטומטית).
  bot_banned: boolean;
  bot_ban_reason: string | null;
  // שאלת אבטחה לאיפוס סיסמה (התשובה נשמרת מוצפנת ב-security_answer_hash).
  security_question: string | null;
  security_answer_hash: string | null;
  // מתי המשתמש קרא ואישר את "חוקי האתר" (שער חובה חד-פעמי לכל חשבון - ראו
  // components/SiteRulesGate.tsx). null = עדיין לא אישר, ייחסם עד שיאשר.
  site_rules_accepted_at: string | null;
  // מתג אישי: קבלת התראות (עקיבה, תגובות, פורום וכו') גם במייל - ראו lib/emailNotifications.ts.
  email_notifications_enabled: boolean;
  // מערכת הפניות (Referral) - ראו lib/referral.ts, supabase/migrations/0034_referrals.sql.
  // מי הזמין את המשתמש הזה (נקבע פעם אחת בהרשמה ע"י הטריגר handle_new_user, לפי ?ref=<username>).
  referred_by: string | null;
  // מתי המפנה קיבל (או נשלל ממנו) את התגמול עבור המשתמש הזה - null = טרם עובד.
  referral_rewarded_at: string | null;
  // מתי המשתמש הזה קיבל את בונוס ההצטרפות שלו (10 מוניטין).
  referral_join_bonus_at: string | null;
  // מספר קרדיטים של חריגת גודל 150MB שנצברו מהפניות מוצלחות (נצבר, נצרך אחד בכל העלאה חריגה).
  referral_size_override_credits: number;
  // ה-IP האחרון שממנו נראה המשתמש (מתעדכן ב-heartbeat) - לבדיקת רמאות בהפניות.
  last_ip: string | null;
  // מאיזו גרסה של חוקי האתר המשתמש אישר לאחרונה - ראו site_settings.site_rules_version.
  // כשהצוות מפרסם עדכון לחוקים (app/api/admin/site-rules/route.ts, action "publish"),
  // הגרסה הגלובלית עולה וכל מי שהמספר שלו נמוך יותר רואה את השער שוב.
  site_rules_seen_version: number;
  // נחסם ע"י הצוות מהעלאת תמונות (אייקון, צילומי מסך, תמונת פרופיל, תמונות בפניות) - lib/imageBan.ts.
  images_banned?: boolean;
  images_ban_reason?: string | null;
  images_banned_at?: string | null;
  created_at: string;
}

export type DeletionRequestStatus = "pending" | "approved" | "rejected";

export interface UserDeletionRequest {
  id: string;
  target_user_id: string;
  requested_by: string;
  reason: string | null;
  status: DeletionRequestStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  target?: Profile;
  requester?: Profile;
}

export interface AppRow {
  id: string;
  developer_id: string;
  // שותף באפליקציה שיתופית (בעלות משותפת של שני משתמשים) - null באפליקציה רגילה. ראו lib/partners.ts.
  partner_id?: string | null;
  // מסלול עסקי (מיגרציה 0091): מחיר באגורות, null = חינמית. last_sale_at = מכירה אחרונה.
  price_cents?: number | null;
  delivery_type?: "file" | "key" | "contact";
  submitted_at?: string;
  last_sale_at?: string | null;
  // הוקפאה ע"י המנהל אחרי חודש בלי קנייה (מיגרציה 0098)
  sales_frozen_at?: string | null;
  // לא עמודה במסד: כרטיס שמוצג בינתיים למנהל בלבד (ראו getAdminPreviewCards)
  admin_preview?: boolean;
  name: string;
  short_description: string;
  description_html: string;
  version: string;
  category: string;
  icon_key: string | null;
  file_key: string;
  file_name: string;
  file_size_bytes: number;
  min_android_version: string | null;
  status: AppStatus;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  downloads_count: number;
  // שיוך ידני לאנדרואיד/תוכנות (גובר על הסיווג האוטומטי לפי סיומת קובץ) - ראו components/AppGrid.tsx.
  platform_override: "apk" | "software" | null;
  download_paused: boolean;
  download_paused_until: string | null;
  admin_note: string | null;
  admin_note_at: string | null;
  // מקור פרסום האפליקציה - "developer_upload" (העלאה ישירה מהדשבורד הפרטי, ניתנת לעריכה
  // ולהעלאת גרסאות חדשות) מול "public_suggestion" (נוצרה מאישור הצעה ציבורית - לא ניתנת
  // לעריכה בכלל ע"י מי שהציע אותה, ראו app/api/apps/[id]/route.ts).
  source: "developer_upload" | "public_suggestion";
  // שם המפתח/חברת הפיתוח האמיתית (קרדיט) - בעיקר רלוונטי לאפליקציות שמקורן בהצעה ציבורית.
  developer_name: string | null;
  // האם האפליקציה/התוכנה פועלת אופליין, חייבת חיבור אינטרנט, או שהמעלה לא יודע - נשאל
  // באותה חלונית אישור שבה נשאלת שאלת "נטפרי" בזמן ההעלאה.
  offline_support: "offline" | "online" | "unknown";
  // נעיצה/קידום ע"י מנהל - אפליקציות נעוצות מוצגות תמיד בראש העמוד הראשי (ראו lib/apps-data.ts).
  pinned: boolean;
  pinned_at: string | null;
  // מתי אושרה הגרסה החדשה האחרונה - תווית "עודכן" לכמה ימים (lib/updatedBadge.ts, מיגרציה 0066).
  last_updated_at?: string | null;
  // כתובת קריאה של עמוד האפליקציה (/apps/<slug>) - ראו lib/appSlug.ts, מיגרציה 0069.
  slug?: string | null;
  package_name?: string | null;
  // צילומי מסך (מפתחות בדלי ה-assets).
  screenshot_keys?: string[] | null;
  // סרטון הסבר (מפתח בדלי ה-assets) - מתנגן אוטומטית ב"איך זה נראה?".
  video_key?: string | null;
  created_at: string;
  updated_at: string;
  developer?: Profile;
  partner?: Profile | null;
}

export type CommunityRequestStatus = "open" | "claimed" | "pending_review" | "fulfilled" | "closed";

// פיצ'ר "בקשות קהילתיות": משתמש מדביק קישור לבקשה מפורום חיצוני, ומתנדב מוריד מהמקור
// ומעלה עבורו את הקובץ. ראו app/community וכן app/api/community-requests.
export interface CommunityRequest {
  comments_count?: number;
  fulfiller?: { username: string } | null;
  id: string;
  requested_by: string;
  title: string;
  source_link: string | null;
  note: string | null;
  category: string | null;
  status: CommunityRequestStatus;
  claimed_by: string | null;
  claimed_at: string | null;
  fulfilled_by: string | null;
  fulfilled_app_id: string | null;
  fulfilled_at: string | null;
  created_at: string;
  updated_at: string;
  requester?: Pick<Profile, "id" | "username"> | null;
  claimer?: Pick<Profile, "id" | "username"> | null;
}

export interface ProRequest {
  id: string;
  developer_id: string;
  status: "pending" | "approved" | "rejected";
  message: string | null;
  admin_message: string | null;
  created_at: string;
  resolved_by: string | null;
  resolved_at: string | null;
  developer?: Profile;
}

export type TicketStatus = "open" | "closed";

export interface Ticket {
  id: string;
  user_id: string;
  subject: string;
  status: TicketStatus;
  started_by_staff: boolean;
  is_business: boolean;
  assigned_staff_id: string | null;
  created_at: string;
  updated_at: string;
  user?: Profile;
}

// reactions: מפה של אימוג'י -> רשימת מזהי משתמשים שהגיבו בו (למשל { "👍": ["uuid1","uuid2"] })
export type MessageReactions = Record<string, string[]>;

export interface TicketMessage {
  id: string;
  ticket_id: string;
  sender_id: string;
  sender_role: "user" | "staff";
  body: string;
  attachment_key: string | null;
  attachment_name: string | null;
  attachment_type: string | null;
  reply_to_id: string | null;
  reactions: MessageReactions;
  edited_at: string | null;
  deleted_at: string | null;
  created_at: string;
  sender?: Profile;
  replyTo?: TicketMessage;
}

export type SuggestionStatus = "pending" | "approved" | "rejected";

export interface AppSuggestion {
  id: string;
  suggested_by: string;
  app_name: string;
  app_link: string | null;
  version: string | null;
  note: string | null;
  screenshot_keys?: string[] | null;
  video_key?: string | null;
  file_key: string | null;
  file_name: string | null;
  file_size_bytes: number | null;
  min_android_version: string | null;
  // שדות שהושלמו כדי להשוות את טופס ההצעה הציבורית לטופס ההעלאה הפרטית של מפתח.
  short_description: string | null;
  description_html: string | null;
  category: string | null;
  icon_key: string | null;
  // שם המפתח/חברת הפיתוח האמיתית - שדה חובה בטופס (קרדיט חובה למפתח המקורי).
  developer_name: string | null;
  // ראו הסבר זהה ב-AppRow למעלה.
  offline_support: "offline" | "online" | "unknown";
  status: SuggestionStatus;
  points_awarded: boolean;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_app_id: string | null;
  created_at: string;
  suggester?: Profile;
}

export type CouncilThreadStatus = "open" | "closed";

export interface CouncilThread {
  id: string;
  title: string;
  status: CouncilThreadStatus;
  opened_by: string;
  auto_approved: boolean;
  created_at: string;
  updated_at: string;
  opener?: Profile;
}

export interface CouncilMessage {
  id: string;
  thread_id: string;
  sender_id: string;
  body: string;
  reply_to_id: string | null;
  reactions: MessageReactions;
  edited_at: string | null;
  deleted_at: string | null;
  created_at: string;
  attachment_key?: string | null;
  attachment_name?: string | null;
  attachment_type?: string | null;
  sender?: Profile;
  replyTo?: CouncilMessage;
}

export type BanAppealStatus = "pending" | "resolved" | "rejected";

export interface BanAppeal {
  id: string;
  user_id: string;
  message: string;
  admin_reply: string | null;
  status: BanAppealStatus;
  replied_by: string | null;
  replied_at: string | null;
  created_at: string;
  updated_at: string;
  user?: Profile;
}

export type ReferralStatus = "rewarded" | "capped" | "blocked_ip" | "revoked";

export interface ReferralEvent {
  id: string;
  referrer_id: string;
  referred_user_id: string;
  signup_ip: string | null;
  status: ReferralStatus;
  referrer_points_awarded: number;
  joiner_points_awarded: number;
  size_credit_awarded: boolean;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  referrer?: Pick<Profile, "id" | "username" | "email">;
  referred?: Pick<Profile, "id" | "username" | "email">;
}

export interface ReferralStatsRecent {
  username: string | null;
  status: ReferralStatus;
  points: number;
  created_at: string;
}

export interface ReferralStats {
  totalJoined: number;
  rewardedCount: number;
  pointsEarned: number;
  sizeCredits: number;
  recent: ReferralStatsRecent[];
}

export interface Category {
  id: string;
  value: string;
  label: string;
  sort_order: number;
  created_at: string;
}
