import { NextResponse } from "next/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { requireUploader } from "@/lib/apiTokens";
import { getCategoriesServer } from "@/lib/categories";
import { MIN_ANDROID_VERSIONS } from "@/lib/androidVersions";
import { planFor, planName } from "@/lib/constants";
import { effectiveMaxUploadMb } from "@/lib/uploadQuota";

export const dynamic = "force-dynamic";

// כל מה שכלי ההעלאה צריך לדעת לפני העלאה: מי מחובר, המכסות שלו, האפליקציות שלו והערכים המותרים.
export async function GET(request: Request) {
  const result = await requireUploader(request);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user, profile } = result;

  const admin = createAdminSupabase();
  const [{ data: apps, error }, categories] = await Promise.all([
    admin
      .from("apps")
      .select("id, name, version, status, source, developer_id, downloads_count, package_name")
      .or(`developer_id.eq.${user.id},partner_id.eq.${user.id}`)
      .neq("status", "archived")
      .order("created_at", { ascending: false }),
    getCategoriesServer()
  ]);
  if (error) return NextResponse.json({ error: `שגיאה: ${error.message}` }, { status: 500 });

  const plan = planFor(profile);
  const rows = apps ?? [];

  return NextResponse.json({
    username: profile.username,
    canUpload: profile.role === "developer" || profile.role === "admin",
    plan: planName(profile),
    maxFileMb: effectiveMaxUploadMb(profile, plan.maxFileMb, { privateUpload: true }),
    maxApps: plan.maxApps,
    appsUsed: rows.filter((a) => a.developer_id === user.id).length,
    maxScreenshots: plan.maxScreenshots,
    apps: rows
      // אפליקציה שמקורה בהצעה ציבורית אינה ניתנת לעדכון ע"י המציע.
      .filter((a) => a.source !== "public_suggestion")
      .map((a) => ({
        id: a.id,
        name: a.name,
        version: a.version,
        status: a.status,
        downloads: a.downloads_count,
        packageName: a.package_name
      })),
    categories: categories.map((c) => ({ value: c.value, label: c.label })),
    androidVersions: MIN_ANDROID_VERSIONS
  });
}
