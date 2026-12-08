import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { getOrCreateKofiCode } from "@/lib/payments/kofi";
import { KOFI } from "@/lib/constants";
import { businessTrackReleased, isBusinessTrackVisible } from "@/lib/businessTrack";

// קוד חד-פעמי לתרומה ל-Ko-fi שמעניקה PRO MAX. המשתמש מדביק אותו בהודעת התרומה.
// חלק מהמסלול העסקי - גלוי רק כשהמסלול משוחרר (או למנהל).
export async function GET() {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user, profile } = result;
  if (!isBusinessTrackVisible(profile, await businessTrackReleased())) {
    return NextResponse.json({ error: "לא זמין" }, { status: 404 });
  }

  if (profile.is_pro_max) return NextResponse.json({ alreadyProMax: true });

  const { code, expiresAt } = await getOrCreateKofiCode(user.id);
  return NextResponse.json({ code, expiresAt, kofiUrl: KOFI.url, amountUsd: KOFI.minAmountUsd });
}
