import { revalidatePath } from "next/cache";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { notifyForApprovedApp } from "@/lib/notifications";
import { awardUploadPointsOnce } from "@/lib/points";

// מה שקורה אחרי שאפליקציה אושרה (מוניטין למפתח, התראות למנויים) ואחרי כל שינוי סטטוס
// (ניקוי מטמון). משותף לאישור ידני של הצוות ולבדיקת ה-AI.
export async function afterApproval(app: { id: string; developer_id: string; partner_id?: string | null; source?: string | null; status: string }) {
  // העלאה פרטית שאושרה - רק עכשיו המפתח מקבל את מוניטין ההעלאה (פעם אחת לכל אפליקציה).
  // אפליקציה ציבורית מקבלת את המוניטין שלה באישור ההצעה (app/api/suggestions/[id]).
  if (app.source !== "public_suggestion") {
    await awardUploadPointsOnce(app.id, app.developer_id, app.partner_id).catch(() => {});
  }
  // אפליקציה שאושרה (חדשה או גרסה חדשה) - שולחים התראות למנויים.
  if (app.status !== "approved") {
    try {
      await notifyForApprovedApp(app.id);
    } catch {
      // התראות לא אמורות להכשיל את האישור
    }
  }
}

export function revalidateApp(app: { id: string; developer_id: string; partner_id?: string | null }) {
  revalidatePath("/");
  revalidatePath(`/apps/${app.id}`);
  revalidatePath("/users");
  revalidatePath(`/users/${app.developer_id}`);
  if (app.partner_id) revalidatePath(`/users/${app.partner_id}`);
}

// מעבר מ-pending בלבד, כדי שהחלטת AI לא תדרוס החלטה שהצוות קיבל באותו רגע - ורק אם לא נשלח
// בינתיים תוכן או קובץ חדש (submitted_at / file_key).
export async function setStatusFromPending(app: { id: string; submitted_at: string; file_key: string }, status: "approved" | "rejected", note: string | null): Promise<boolean> {
  const now = new Date().toISOString();
  const { data } = await createAdminSupabase()
    .from("apps")
    .update({ status, review_note: note, reviewed_by: null, reviewed_at: now, updated_at: now, ...(status === "rejected" ? { was_rejected: true } : {}) })
    .eq("id", app.id)
    .eq("status", "pending")
    .eq("submitted_at", app.submitted_at)
    .eq("file_key", app.file_key)
    .select("id");
  return !!data?.length;
}
