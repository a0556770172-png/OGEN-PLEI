import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/business/requireAdmin";
import { createAdminSupabase } from "@/lib/supabase/admin";

// המנהל טיפל בתשלום תקוע (אישר הזמנה ידנית או החזיר את הכסף) - הוא יורד מרשימת הבדיקה.
export async function POST(request: Request) {
  const a = await requireAdmin();
  if ("res" in a) return a.res;
  const { transactionId } = await request.json().catch(() => ({}));
  if (typeof transactionId !== "string" || !transactionId) return NextResponse.json({ error: "חסר מזהה תשלום" }, { status: 400 });
  const { data, error } = await createAdminSupabase()
    .from("kofi_donations")
    .update({ status: "resolved" })
    .eq("kofi_transaction_id", transactionId)
    .not("status", "in", "(granted,app_paid)")
    .select("kofi_transaction_id");
  if (error || !data?.length) return NextResponse.json({ error: "התשלום לא נמצא" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
