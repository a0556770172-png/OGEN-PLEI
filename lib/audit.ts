import { createAdminSupabase } from "./supabase/admin";

export type AuditAction =
  | "ban_user" | "unban_user"
  | "approve_app" | "reject_app" | "approve_app_version" | "reject_app_version" | "delete_app" | "change_app_category" | "change_app_platform" | "change_app_offline"
  | "pin_app" | "unpin_app"
  | "approve_suggestion" | "reject_suggestion"
  | "approve_pro" | "reject_pro"
  | "approve_deletion_request" | "reject_deletion_request"
  | "approve_app_report" | "reject_app_report"
  | "resolve_duplicate_report" | "reject_duplicate_report"
  | "edit_user_profile"
  | "adjust_points"
  | "transfer_app"
  | "grant_size_override" | "revoke_size_override"
  | "grant_unlimited_public_upload" | "revoke_unlimited_public_upload"
  | "reply_ban_appeal"
  | "release_referral" | "revoke_referral"
  | "edit_site_rules" | "publish_site_rules_update"
  | "hide_site_review" | "unhide_site_review" | "delete_site_review"
  | "delete_app_review"
  | "hide_forum_post" | "unhide_forum_post" | "delete_forum_post"
  | "pin_forum_post" | "unpin_forum_post"
  | "forum_ban_user" | "forum_unban_user"
  | "bot_block_user"
  | "send_password_reset" | "set_temp_password" | "reset_password_by_question"
  | "close_all_tickets"
  | "bot_ban_user" | "bot_unban_user"
  | "ban_images" | "unban_images" | "view_dm_thread";

// רושם שורה בלוג הביקורת עבור כל פעולת ניהול/פיקוח משמעותית - כדי שהמנהל יוכל לראות בדיוק
// מי עשה מה, מתי, ולמי, ובמידה וניתן - לבטל את הפעולה. undoable מסמן אם יש כפתור "בטל" זמין.
export async function logAudit(params: {
  actorId: string;
  action: AuditAction;
  targetType: string;
  targetId?: string | null;
  targetLabel?: string | null;
  meta?: Record<string, unknown>;
  undoable?: boolean;
}): Promise<void> {
  try {
    const admin = createAdminSupabase();
    await admin.from("audit_log").insert({
      actor_id: params.actorId,
      action: params.action,
      target_type: params.targetType,
      target_id: params.targetId ?? null,
      target_label: params.targetLabel ?? null,
      meta: params.meta ?? {},
      undoable: params.undoable ?? false
    });
  } catch {
    // רישום הלוג לא אמור אף פעם להפיל את הפעולה המקורית - נכשל בשקט אם יש בעיה זמנית
  }
}
