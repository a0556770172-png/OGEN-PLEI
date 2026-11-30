import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// ספירת התקנות של האפליקציה והתוכנה - מנהל בלבד
export async function GET() {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  if (result.profile.role !== "admin") {
    return NextResponse.json({ error: "רק מנהל יכול לראות את נתוני ההתקנות" }, { status: 403 });
  }
  const { data, error } = await createAdminSupabase().rpc("app_install_stats");
  if (error) return NextResponse.json({ error: "שגיאה בטעינת הנתונים" }, { status: 500 });
  return NextResponse.json({ rows: data ?? [] });
}
