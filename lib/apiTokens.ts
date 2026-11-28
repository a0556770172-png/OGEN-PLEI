import { createHash, randomBytes, randomInt } from "crypto";
import { createAdminSupabase } from "./supabase/admin";
import { loadActiveProfile, requireProfile } from "./auth-helpers";
import type { Profile } from "@/types/database";

// אסימונים של כלי ההעלאה מהמחשב. אסימון תקף *רק* בנתיבים שקוראים ל-requireUploader
// (העלאת אפליקציה, גרסה חדשה, ו-/api/cli) - לא בשום פעולה אחרת באתר.

export const TOKEN_PREFIX = "ogp_";
export const TOKEN_TTL_DAYS = 90;
export const MAX_TOKENS_PER_USER = 10;
export const AUTH_REQUEST_TTL_SECONDS = 600;

// בלי אותיות/ספרות שמתבלבלות (0/O, 1/I/L)
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;
const LAST_USED_RESOLUTION_MS = 60 * 60 * 1000;

export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret, "utf8").digest("hex");
}

export function newToken(): string {
  return TOKEN_PREFIX + randomBytes(32).toString("base64url");
}

export function newDeviceCode(): string {
  return randomBytes(32).toString("base64url");
}

export function newUserCode(): string {
  return Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
}

// מקבל קוד כפי שהמשתמש הקליד ("abcd-efgh", עם רווחים וכו') ומחזיר את הצורה השמורה, או null.
export function normalizeUserCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const code = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c)) ? code : null;
}

export function formatUserCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export function cleanDeviceName(input: unknown): string {
  const name = typeof input === "string" ? input.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 60) : "";
  return name || "מחשב לא ידוע";
}

export function bearerToken(request: Request): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "");
  return match ? match[1] : null;
}

type Uploader =
  | { user: { id: string }; profile: Profile; viaToken: boolean; tokenId?: string }
  | { error: string; status: number };

const INVALID_TOKEN = { error: "החיבור של כלי ההעלאה פג או בוטל - יש להתחבר מחדש (ogenplay login)", status: 401 };

// מזהה את המעלה: לפי אסימון של כלי ההעלאה (כותרת Authorization), ואם אין - לפי ההתחברות הרגילה בדפדפן.
export async function requireUploader(request: Request): Promise<Uploader> {
  const token = bearerToken(request);
  if (token === null) {
    const result = await requireProfile();
    return "error" in result ? result : { ...result, viaToken: false };
  }
  if (!token.startsWith(TOKEN_PREFIX) || token.length > 100) return INVALID_TOKEN;

  const admin = createAdminSupabase();
  const { data: row } = await admin
    .from("api_tokens")
    .select("id, user_id, expires_at, last_used_at")
    .eq("token_hash", hashSecret(token))
    .maybeSingle();
  if (!row || new Date(row.expires_at).getTime() <= Date.now()) return INVALID_TOKEN;

  const result = await loadActiveProfile(row.user_id);
  if ("error" in result) return result;

  if (!row.last_used_at || Date.now() - new Date(row.last_used_at).getTime() > LAST_USED_RESOLUTION_MS) {
    await admin.from("api_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", row.id);
  }

  return {
    user: { id: row.user_id },
    // הרשאות צוות פיקוח לא עוברות דרך אסימון.
    profile: { ...result.profile, is_moderator: false },
    viaToken: true,
    tokenId: row.id
  };
}

// ניתוק כל המחשבים המחוברים של משתמש (למשל אחרי איפוס סיסמה).
export async function revokeAllTokens(userId: string): Promise<void> {
  const admin = createAdminSupabase();
  await admin.from("api_tokens").delete().eq("user_id", userId);
  await admin.from("cli_auth_requests").delete().eq("user_id", userId);
}

// הגבלת קצב פשוטה בזיכרון (לכל מופע של השרת בנפרד) - לנתיבי החיבור של הכלי.
const hits = new Map<string, number[]>();
export function rateLimited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return true;
  }
  if (hits.size >= 5000) hits.clear();
  recent.push(now);
  hits.set(key, recent);
  return false;
}
