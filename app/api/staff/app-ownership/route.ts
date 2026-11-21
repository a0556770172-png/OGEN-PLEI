import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireProfile, isStaff } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";
import { previewOwnership, transferOwnership, findUserByUsername, type AppSource, type OwnershipTarget } from "@/lib/appOwnership";

export const dynamic = "force-dynamic";

// טאב "ציבורי ופרטי" בלוח המנהל ובלוח הפיקוח (components/AppOwnershipPanel.tsx).
// הלוגיקה והחישוב של המוניטין - ב-lib/appOwnership.ts.

async function requireStaff() {
  const result = await requireProfile();
  if ("error" in result) return { error: NextResponse.json({ error: result.error }, { status: result.status }) };
  if (!isStaff(result.profile)) return { error: NextResponse.json({ error: "רק צוות יכול לבצע פעולה זו" }, { status: 403 }) };
  return { profile: result.profile };
}

// GET ?q=שם - חיפוש אפליקציות (לא כולל שנדחו), עם הבעלים, הסוג, הורדות ולייקים.
export async function GET(request: Request) {
  const auth = await requireStaff();
  if ("error" in auth) return auth.error;

  const q = (new URL(request.url).searchParams.get("q") ?? "").trim();
  const admin = createAdminSupabase();
  let query = admin
    .from("apps")
    .select("id, name, source, status, downloads_count, developer_id, partner_id, developer_name, developer:profiles!apps_developer_id_fkey(username), partner:profiles!apps_partner_id_fkey(username)")
    .neq("status", "rejected")
    .order("created_at", { ascending: false })
    .limit(40);
  if (q) query = query.ilike("name", `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  const { data: apps } = await query;

  const ids = (apps ?? []).map((a) => a.id);
  const { data: likes } = ids.length
    ? await admin.from("app_likes").select("app_id").in("app_id", ids).limit(10000)
    : { data: [] as { app_id: string }[] };
  const likeMap = new Map<string, number>();
  for (const l of likes ?? []) likeMap.set(l.app_id, (likeMap.get(l.app_id) ?? 0) + 1);

  return NextResponse.json({
    apps: (apps ?? []).map((a: any) => ({
      id: a.id,
      name: a.name,
      source: a.source === "public_suggestion" ? "public_suggestion" : "developer_upload",
      status: a.status,
      downloads: a.downloads_count ?? 0,
      likes: likeMap.get(a.id) ?? 0,
      owner: a.developer?.username ?? "—",
      partner: a.partner?.username ?? null,
      developerName: a.developer_name ?? null
    }))
  });
}

// POST { appId, toSource: "public_suggestion" | "developer_upload", toUsername?, toPartnerUsername?, confirm? }
//   toUsername - הבעלים החדש (ריק = הבעלים נשאר).
//   toPartnerUsername - שותף באפליקציה שיתופית (ריק = אפליקציה רגילה בלי שותף, גם כדי להסיר שותף קיים).
// בלי confirm - תצוגה מקדימה בלבד (מה יקרה למוניטין). עם confirm: true - ביצוע.
export async function POST(request: Request) {
  const auth = await requireStaff();
  if ("error" in auth) return auth.error;

  const body = await request.json().catch(() => ({}));
  const appId = typeof body.appId === "string" ? body.appId : "";
  const toSource: AppSource | null =
    body.toSource === "public_suggestion" || body.toSource === "developer_upload" ? body.toSource : null;
  if (!appId || !toSource) return NextResponse.json({ error: "בקשה לא תקינה" }, { status: 400 });

  let toUserId: string | null = null;
  const toUsername = typeof body.toUsername === "string" ? body.toUsername.trim() : "";
  if (toUsername) {
    const user = await findUserByUsername(toUsername);
    if (!user) return NextResponse.json({ error: `לא נמצא משתמש בשם "${toUsername}"` }, { status: 404 });
    toUserId = user.id;
  }

  let toPartnerId: string | null = null;
  const toPartnerUsername = typeof body.toPartnerUsername === "string" ? body.toPartnerUsername.trim() : "";
  if (toPartnerUsername) {
    if (toSource !== "developer_upload") {
      return NextResponse.json({ error: "שותף אפשרי רק באפליקציה פרטית" }, { status: 400 });
    }
    const partner = await findUserByUsername(toPartnerUsername);
    if (!partner) return NextResponse.json({ error: `לא נמצא משתמש בשם "${toPartnerUsername}"` }, { status: 404 });
    toPartnerId = partner.id;
  }

  const target: OwnershipTarget = { toSource, toUserId, toPartnerId };

  if (!body.confirm) {
    const preview = await previewOwnership(appId, target);
    if ("error" in preview) return NextResponse.json({ error: preview.error }, { status: 400 });
    return NextResponse.json({ preview });
  }

  const done = await transferOwnership(appId, target);
  if ("error" in done) return NextResponse.json({ error: done.error }, { status: 400 });

  const names = (users: { username: string }[]) => users.map((u) => u.username).join(" ו-");
  await logAudit({
    actorId: auth.profile.id,
    action: "transfer_app",
    targetType: "app",
    targetId: appId,
    targetLabel: done.appName,
    meta: {
      fromSource: done.fromSource,
      toSource: done.toSource,
      from: names(done.fromHolders),
      to: names(done.toHolders),
      shared: done.toHolders.length > 1,
      points: done.changes.filter((c) => c.delta > 0).reduce((sum, c) => sum + c.delta, 0)
    },
    undoable: false
  });

  // התראה לכל מי שהאפליקציה/המוניטין שלו השתנו, כדי שידעו למה.
  if (done.holdersChange) {
    const admin = createAdminSupabase();
    const involved = new Map<string, string>();
    for (const u of [...done.fromHolders, ...done.toHolders]) involved.set(u.id, u.username);
    const toIds = new Set(done.toHolders.map((u) => u.id));
    const shared = done.toHolders.length > 1;
    const notifs = [...involved.keys()].map((uid) => {
      const change = done.changes.find((c) => c.id === uid);
      const delta = change?.delta ?? 0;
      const pointsNote = delta > 0 ? ` קיבלת ${delta} מוניטין.` : delta < 0 ? ` ירדו לך ${-delta} מוניטין (הם עברו יחד עם האפליקציה).` : "";
      if (toIds.has(uid)) {
        const others = done.toHolders.filter((u) => u.id !== uid);
        return {
          user_id: uid,
          kind: "app_transfer",
          title: shared ? `"${done.appName}" היא עכשיו שיתופית` : `"${done.appName}" הועברה אליך`,
          body:
            (shared
              ? `אתה שותף עם ${others.map((u) => u.username).join(", ")} - המוניטין מתחלק ביניכם שווה בשווה, ושניכם יכולים לערוך אותה מהדשבורד.`
              : done.toSource === "developer_upload"
              ? "היא עכשיו אפליקציה פרטית שלך - אפשר לערוך אותה מהדשבורד."
              : "היא אפליקציה ציבורית בקרדיט שלך.") + pointsNote,
          url: `/apps/${appId}`
        };
      }
      return {
        user_id: uid,
        kind: "app_transfer",
        title: `"${done.appName}" הועברה ל-${names(done.toHolders)}`,
        body: delta ? `המוניטין שהאפליקציה צברה עבר יחד איתה.${pointsNote}` : "הצוות העביר את הבעלות על האפליקציה.",
        url: `/apps/${appId}`
      };
    });
    if (notifs.length) await admin.from("user_notifications").insert(notifs);
  }

  revalidatePath("/");
  revalidatePath(`/apps/${appId}`);
  for (const u of [...done.fromHolders, ...done.toHolders]) revalidatePath(`/users/${u.id}`);
  return NextResponse.json({ ok: true, result: done });
}
