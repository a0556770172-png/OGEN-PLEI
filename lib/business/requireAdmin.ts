import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";

export async function requireAdmin() {
  const result = await requireProfile();
  if ("error" in result) return { res: NextResponse.json({ error: result.error }, { status: result.status }) };
  if (result.profile.role !== "admin") return { res: NextResponse.json({ error: "רק המנהל" }, { status: 403 }) };
  return { profile: result.profile };
}
