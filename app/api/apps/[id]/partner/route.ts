import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { notifyUsers } from "@/lib/notifications";

// DELETE - השותף עוזב את השותפות. האפליקציה נשארת אצל הבעלים כאפליקציה רגילה; המוניטין שכבר
// נצבר נשאר אצל כל אחד, ומכאן והלאה כל המוניטין החדש הולך לבעלים. הבעלים לא יכול "לזרוק"
// שותף בעצמו - רק צוות (הטאב "ציבורי ופרטי") יכול לשנות את ההרכב ולחלק מחדש את המוניטין.
export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user, profile } = result;

  const admin = createAdminSupabase();
  const { data: app } = await admin.from("apps").select("id, name, developer_id, partner_id").eq("id", params.id).single();
  if (!app) return NextResponse.json({ error: "האפליקציה לא נמצאה" }, { status: 404 });
  if (app.partner_id !== user.id) {
    return NextResponse.json({ error: "רק השותף באפליקציה יכול לעזוב את השותפות" }, { status: 403 });
  }

  const { error } = await admin.from("apps").update({ partner_id: null, updated_at: new Date().toISOString() }).eq("id", app.id);
  if (error) return NextResponse.json({ error: `שגיאה בעזיבת השותפות: ${error.message}` }, { status: 500 });

  notifyUsers([app.developer_id], {
    kind: "app_partner",
    title: `${profile.username} עזב את השותפות באפליקציה "${app.name}"`,
    body: "האפליקציה נשארה אצלך כאפליקציה רגילה, וכל המוניטין החדש שלה הולך אליך.",
    url: `/apps/${app.id}`
  }).catch(() => {});

  revalidatePath("/");
  revalidatePath(`/apps/${app.id}`);
  revalidatePath(`/users/${app.developer_id}`);
  revalidatePath(`/users/${user.id}`);
  return NextResponse.json({ ok: true });
}
