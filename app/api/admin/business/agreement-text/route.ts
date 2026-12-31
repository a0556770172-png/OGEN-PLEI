import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/business/requireAdmin";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { cleanClauses, getCurrentAgreement } from "@/lib/business/agreementStore";

export const dynamic = "force-dynamic";

export async function GET() {
  const a = await requireAdmin();
  if ("res" in a) return a.res;
  try {
    return NextResponse.json(await getCurrentAgreement());
  } catch {
    return NextResponse.json({ error: "טעינת ההסכם נכשלה" }, { status: 500 });
  }
}

// שמירת נוסח חדש = גרסה חדשה. הסכמים שכבר נחתמו שומרים את הנוסח המקורי שלהם.
export async function POST(request: Request) {
  const a = await requireAdmin();
  if ("res" in a) return a.res;
  const body = await request.json().catch(() => ({}));
  const cleaned = cleanClauses(body.clauses);
  if ("error" in cleaned) return NextResponse.json({ error: cleaned.error }, { status: 400 });

  const changed = NextResponse.json({ error: "ההסכם השתנה בינתיים בחלון אחר. רעננו את הדף ונסו שוב." }, { status: 409 });
  let current;
  try {
    current = await getCurrentAgreement();
  } catch {
    return NextResponse.json({ error: "שמירת ההסכם נכשלה" }, { status: 500 });
  }
  if (body.baseVersion !== current.version) return changed;
  const version = current.version + 1;
  const { error } = await createAdminSupabase()
    .from("business_agreement_versions")
    .insert({ version, clauses: cleaned.clauses, requires_resign: body.requiresResign === true, created_by: a.profile.id });
  if (error) return error.code === "23505" ? changed : NextResponse.json({ error: "שמירת ההסכם נכשלה" }, { status: 500 });
  return NextResponse.json({ ok: true, version, clauses: cleaned.clauses });
}
