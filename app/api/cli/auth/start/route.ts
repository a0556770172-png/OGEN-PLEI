import { NextResponse } from "next/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import {
  AUTH_REQUEST_TTL_SECONDS,
  cleanDeviceName,
  formatUserCode,
  hashSecret,
  newDeviceCode,
  newUserCode,
  rateLimited
} from "@/lib/apiTokens";

const MAX_OPEN_REQUESTS = 2000;

// שלב 1 בחיבור כלי ההעלאה: הכלי מקבל קוד להצגה למשתמש, וקוד סודי לבדיקה אם כבר אושר.
export async function POST(request: Request) {
  const ip = request.headers.get("x-real-ip") || "unknown";
  if (rateLimited(`cli-start:${ip}`, 10, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "יותר מדי ניסיונות חיבור. נסו שוב בעוד כמה דקות." }, { status: 429 });
  }

  const { deviceName } = await request.json().catch(() => ({}));
  const admin = createAdminSupabase();
  await admin.from("cli_auth_requests").delete().lt("expires_at", new Date().toISOString());

  const { count } = await admin.from("cli_auth_requests").select("id", { count: "exact", head: true });
  if ((count ?? 0) >= MAX_OPEN_REQUESTS) {
    return NextResponse.json({ error: "יש כרגע עומס בבקשות חיבור. נסו שוב בעוד כמה דקות." }, { status: 429 });
  }

  const deviceCode = newDeviceCode();
  const userCode = newUserCode();
  const { error } = await admin.from("cli_auth_requests").insert({
    device_hash: hashSecret(deviceCode),
    user_code: userCode,
    device_name: cleanDeviceName(deviceName),
    expires_at: new Date(Date.now() + AUTH_REQUEST_TTL_SECONDS * 1000).toISOString()
  });
  if (error) return NextResponse.json({ error: `שגיאה בפתיחת בקשת החיבור: ${error.message}` }, { status: 500 });

  return NextResponse.json({
    deviceCode,
    userCode: formatUserCode(userCode),
    expiresIn: AUTH_REQUEST_TTL_SECONDS,
    interval: 5
  });
}
