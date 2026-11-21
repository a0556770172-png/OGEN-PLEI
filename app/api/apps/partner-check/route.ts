import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { resolvePartner } from "@/lib/partners";

export const dynamic = "force-dynamic";

// GET ?username=... - בדיקה מהירה (בטופס ההעלאה השיתופית) שהמשתמש שנבחר יכול להיות שותף:
// קיים, מפתח, לא חסום ולא המשתמש עצמו. כך מגלים טעות לפני העלאת קובץ גדול.
export async function GET(request: Request) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const username = new URL(request.url).searchParams.get("username") ?? "";
  const partner = await resolvePartner(username, result.user.id);
  if ("error" in partner) return NextResponse.json({ error: partner.error }, { status: 400 });
  return NextResponse.json({ ok: true, username: partner.username });
}
