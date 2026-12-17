import { NextResponse } from "next/server";
import { getHomeCards } from "@/lib/apps-data";

export const dynamic = "force-dynamic";

// שאר הכרטיסים של עמוד הבית (אחרי ה-INITIAL_CARDS הראשונים שנשלחים בדף עצמו). זהה לכל הגולשים,
// ולכן אפשר לשמור אותו כמה שניות (גם ב-nginx).
export async function GET(request: Request) {
  const skip = Math.max(0, parseInt(new URL(request.url).searchParams.get("skip") ?? "0", 10) || 0);
  const { cards } = await getHomeCards();
  const items = cards.slice(skip);
  return NextResponse.json({ items }, { headers: { "Cache-Control": "public, max-age=15" } });
}
