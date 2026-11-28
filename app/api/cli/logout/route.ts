import { NextResponse } from "next/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { bearerToken, hashSecret } from "@/lib/apiTokens";

// הכלי מתנתק: מוחק את האסימון שאיתו הוא פונה.
export async function POST(request: Request) {
  const token = bearerToken(request);
  if (!token) return NextResponse.json({ error: "בקשה לא תקינה" }, { status: 400 });

  const admin = createAdminSupabase();
  const { error } = await admin.from("api_tokens").delete().eq("token_hash", hashSecret(token));
  if (error) return NextResponse.json({ error: `שגיאה: ${error.message}` }, { status: 500 });

  return NextResponse.json({ ok: true });
}
