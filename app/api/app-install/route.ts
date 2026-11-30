import { NextResponse, type NextRequest } from "next/server";
import { CLIENT_COOKIE, isOfficialClient } from "@/lib/clientGuard";
import { createAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// דיווח יומי "מותקן כאן" מהאפליקציה/התוכנה הרשמית. רק לקוח עם עוגייה חתומה נספר,
// והפלטפורמה נלקחת מהאסימון החתום ולא מגוף הבקשה.
export async function POST(request: NextRequest) {
  const token = request.cookies.get(CLIENT_COOKIE)?.value;
  if (!token || !(await isOfficialClient(token, process.env.OGEN_CLIENT_SECRET))) {
    return NextResponse.json({ error: "לקוח לא מזוהה" }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  const id = body?.id;
  const versionName = body?.versionName;
  const versionCode = body?.versionCode;
  if (
    typeof id !== "string" || !/^[a-zA-Z0-9-]{16,64}$/.test(id) ||
    typeof versionName !== "string" || !/^[0-9A-Za-z.\-]{1,20}$/.test(versionName) ||
    !Number.isInteger(versionCode) || versionCode < 0 || versionCode > 1_000_000_000
  ) {
    return NextResponse.json({ error: "בקשה לא תקינה" }, { status: 400 });
  }
  // first_seen לא נשלח, ולכן נשאר מהדיווח הראשון
  const { error } = await createAdminSupabase().from("app_installs").upsert(
    {
      platform: token.split(".")[1],
      install_id: id,
      version_name: versionName,
      version_code: versionCode,
      last_seen: new Date().toISOString()
    },
    { onConflict: "platform,install_id" }
  );
  if (error) return NextResponse.json({ error: "שגיאה בשמירה" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
