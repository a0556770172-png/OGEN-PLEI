import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { getOrCreateKofiCode } from "@/lib/payments/kofi";
import { KOFI } from "@/lib/constants";

// קוד חד-פעמי לתרומה ל-Ko-fi שמעניקה PRO MAX. המשתמש מדביק אותו בהודעת התרומה.
// זמין לכל משתמש מחובר שאין לו PRO MAX.
export async function GET() {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user, profile } = result;

  if (profile.is_pro_max) return NextResponse.json({ alreadyProMax: true });

  const { code, expiresAt } = await getOrCreateKofiCode(user.id);
  return NextResponse.json({ code, expiresAt, kofiUrl: KOFI.url, amountUsd: KOFI.minAmountUsd });
}
