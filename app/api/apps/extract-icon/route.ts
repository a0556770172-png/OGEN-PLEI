import { NextResponse } from "next/server";
import { requireUploader } from "@/lib/apiTokens";
import { extractIconFromUpload } from "@/lib/extractIcon";

export const maxDuration = 60;
export const runtime = "nodejs";

export async function POST(request: Request) {
  const result = await requireUploader(request);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user, profile } = result;

  if (profile.role !== "developer" && profile.role !== "admin") {
    return NextResponse.json({ error: "רק חשבון מפתח יכול לחלץ אייקון" }, { status: 403 });
  }

  const { fileKey, packageOnly } = await request.json();
  if (!fileKey || typeof fileKey !== "string") {
    return NextResponse.json({ error: "חסר מזהה קובץ" }, { status: 400 });
  }

  // אבטחה: מוודאים שהקובץ באמת שייך למפתח המבקש (המפתחות תמיד בפורמט apps/{userId}/...)
  if (!fileKey.startsWith(`apps/${user.id}/`) || fileKey.includes("..")) {
    return NextResponse.json({ error: "אין הרשאה לקובץ הזה" }, { status: 403 });
  }

  const result2 = await extractIconFromUpload(fileKey, user.id, packageOnly === true);
  return NextResponse.json(result2);
}
