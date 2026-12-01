import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireProfile, isStaff } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createDownloadUrl, BUCKETS } from "@/lib/r2";
import { extractIconFromUpload } from "@/lib/extractIcon";
import { isRasterImage } from "@/lib/icon/image";

export const maxDuration = 60;
export const runtime = "nodejs";

// בעבר נשמרו כ"אייקון" גם קבצים שאינם תמונה (ה-XML של אייקון אדפטיבי). מאתרים אותם ומסמנים
// את האפליקציה כחסרת אייקון, כדי שהחילוץ ירוץ עליה מחדש. אם הבדיקה עצמה נכשלת - לא נוגעים.
async function clearBrokenIcons(admin: ReturnType<typeof createAdminSupabase>): Promise<number> {
  const { data } = await admin.from("apps").select("id, icon_key").like("icon_key", "%-auto-extracted.%");
  const list = data ?? [];
  let cleared = 0;
  for (let i = 0; i < list.length; i += 8) {
    await Promise.all(
      list.slice(i, i + 8).map(async (app) => {
        try {
          const url = await createDownloadUrl(BUCKETS.assets, app.icon_key as string);
          const res = await fetch(url, { cache: "no-store", headers: { Range: "bytes=0-15" }, signal: AbortSignal.timeout(8000) });
          if (!res.ok) return;
          if (isRasterImage(Buffer.from(await res.arrayBuffer()))) return;
          const { error } = await admin.from("apps").update({ icon_key: null }).eq("id", app.id).eq("icon_key", app.icon_key);
          if (!error) cleared++;
        } catch {
          // לא הצלחנו לבדוק - משאירים כמו שזה
        }
      })
    );
  }
  return cleared;
}

// חילוץ אייקון "למפרע" לאפליקציות ותוכנות שכבר פורסמו בלי אייקון.
// אפליקציה אחת בכל קריאה, כדי שכל קריאה תחזור בזמן. הלקוח שולח ב-skip את אלה שכבר נכשלו,
// אחרת אותה אפליקציה הייתה נבחרת שוב ושוב.
export async function POST(request: Request) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { profile } = result;

  if (!isStaff(profile)) {
    return NextResponse.json({ error: "אין הרשאה" }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const skip: string[] = Array.isArray(body?.skip)
    ? body.skip.filter((id: unknown) => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)).slice(0, 500)
    : [];

  const admin = createAdminSupabase();
  const startedAt = Date.now();
  const repaired = body?.checkBroken === true ? await clearBrokenIcons(admin) : 0;

  const missing = (columns: string, head = false) => {
    let query = admin
      .from("apps")
      .select(columns, head ? { count: "exact", head: true } : undefined)
      .is("icon_key", null)
      .not("file_key", "is", null)
      .neq("status", "archived");
    if (skip.length) query = query.not("id", "in", `(${skip.join(",")})`);
    return query;
  };

  const { data } = await missing("id, name, developer_id, file_key").limit(1);
  const app = (data as unknown as { id: string; name: string; developer_id: string; file_key: string }[] | null)?.[0];

  const results: { id: string; name: string; ok: boolean; reason?: string; detail?: string; ms: number }[] = [];
  if (app) {
    const iconResult = await extractIconFromUpload(app.file_key, app.developer_id);
    let ok = false;
    let reason: string | undefined;
    let detail: string | undefined;
    // "!== null" ולא בדיקת אמת, כדי ש-TypeScript יצמצם את הטיפוס
    if (iconResult.iconKey !== null) {
      const { error } = await admin.from("apps").update({ icon_key: iconResult.iconKey }).eq("id", app.id);
      ok = !error;
      if (error) {
        reason = "save-failed";
        detail = error.message;
      }
    } else {
      reason = iconResult.reason;
      detail = iconResult.detail;
    }
    results.push({ id: app.id, name: app.name, ok, reason, detail, ms: Date.now() - startedAt });
    if (ok) revalidatePath("/");
    else skip.push(app.id);
  }

  const { count: remaining } = await missing("id", true);

  return NextResponse.json({
    processed: results.length,
    succeeded: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok),
    results,
    repaired,
    remaining: remaining ?? 0,
    batchMs: Date.now() - startedAt
  });
}
