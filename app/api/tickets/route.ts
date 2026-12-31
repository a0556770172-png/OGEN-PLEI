import { NextResponse } from "next/server";
import { requireProfile, isStaff } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { businessTrackReleased, isBusinessTrackVisible } from "@/lib/businessTrack";
import { notifyAdmins } from "@/lib/push";

export const dynamic = "force-dynamic";

// האם להציע "פנייה עסקית" בטופס - לפי אותו מתג שמשחרר את המסלול העסקי.
export async function GET() {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ businessVisible: isBusinessTrackVisible(result.profile, await businessTrackReleased()) });
}

// יצירת פנייה חדשה למנהל. כל משתמש מחובר (רגיל/מפתח) יכול לפתוח פנייה.
export async function POST(request: Request) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user, profile } = result;

  const { subject, message, business } = await request.json().catch(() => ({}));
  if (!subject?.trim() || !message?.trim()) {
    return NextResponse.json({ error: "חובה למלא נושא ותוכן לפנייה" }, { status: 400 });
  }

  const isBusiness = business === true && isBusinessTrackVisible(profile, await businessTrackReleased());
  const admin = createAdminSupabase();
  const { data: ticket, error } = await admin
    .from("tickets")
    .insert({ user_id: user.id, subject: subject.trim(), is_business: isBusiness })
    .select()
    .single();

  if (error || !ticket) {
    return NextResponse.json(
      { error: error?.message ? `שגיאה ביצירת הפנייה: ${error.message}` : "שגיאה ביצירת הפנייה" },
      { status: 500 }
    );
  }

  await admin.from("ticket_messages").insert({
    ticket_id: ticket.id,
    sender_id: user.id,
    sender_role: isStaff(profile) ? "staff" : "user",
    body: message.trim()
  });

  if (isBusiness) {
    notifyAdmins({ title: "פנייה עסקית חדשה", body: subject.trim().slice(0, 120), url: "/dashboard/admin?tab=tickets" }).catch(() => {});
  }

  return NextResponse.json({ ticket });
}
