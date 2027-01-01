import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// אפשרויות לבחירת התוכנה שמילאה בקשת קהילה. בלי חיפוש: ההעלאות האחרונות של המשתמש, ואחריהן
// תוכנות ששמן דומה לשם הבקשה. עם חיפוש: לפי שם בכל החנות.
export async function GET(request: Request) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user } = result;

  const params = new URL(request.url).searchParams;
  const clean = (s: string | null) => (s ?? "").replace(/[%_\\,()*"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  const q = clean(params.get("q"));
  const title = clean(params.get("title"));

  const admin = createAdminSupabase();
  const base = () =>
    admin.from("apps").select("id, name, version, developer_id").eq("status", "approved").is("price_cents", null);

  const queries = q
    ? [base().ilike("name", `%${q}%`).order("created_at", { ascending: false }).limit(10)]
    : [
        base().eq("developer_id", user.id).order("created_at", { ascending: false }).limit(6),
        ...(title.length >= 2 ? [base().ilike("name", `%${title}%`).limit(5)] : [])
      ];

  const rows = (await Promise.all(queries)).flatMap((r) => r.data ?? []);
  const unique = [...new Map(rows.map((a) => [a.id, a])).values()];
  return NextResponse.json({
    apps: unique.map((a) => ({ id: a.id, name: a.name, version: a.version, mine: a.developer_id === user.id }))
  });
}
