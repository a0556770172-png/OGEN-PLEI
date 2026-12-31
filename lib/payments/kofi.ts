import { randomBytes, timingSafeEqual } from "crypto";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { KOFI } from "@/lib/constants";

// קוד חד-פעמי לתרומה: OGEN-XXXX-XXXX. בלי תווים דומים (0/O, 1/I) כדי שקל להעתיק.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_RE = /OGEN-[A-Z2-9]{4}-[A-Z2-9]{4}/i;

export function randomChunk(len: number): string {
  const bytes = randomBytes(len);
  let out = "";
  for (let i = 0; i < len; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

export function extractKofiCode(message: string | null | undefined): string | null {
  if (!message) return null;
  const m = message.match(CODE_RE);
  return m ? m[0].toUpperCase() : null;
}

// מחזיר קוד פעיל קיים של המשתמש, או יוצר חדש. קוד שנוצל לא מוחזר.
export async function getOrCreateKofiCode(profileId: string): Promise<{ code: string; expiresAt: string }> {
  const admin = createAdminSupabase();
  const nowIso = new Date().toISOString();
  const { data: existing } = await admin
    .from("kofi_claims")
    .select("code, expires_at")
    .eq("profile_id", profileId)
    .is("used_at", null)
    .gt("expires_at", nowIso)
    .order("created_at", { ascending: false })
    .limit(1);
  if (existing?.[0]) return { code: existing[0].code, expiresAt: existing[0].expires_at };

  const code = `OGEN-${randomChunk(4)}-${randomChunk(4)}`;
  const expiresAt = new Date(Date.now() + KOFI.codeValidDays * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await admin.from("kofi_claims").insert({ code, profile_id: profileId, expires_at: expiresAt });
  if (error) throw error;
  return { code, expiresAt };
}

// השוואה בזמן קבוע, כדי שלא ידלפו תווים של הטוקן דרך זמן התגובה.
export function tokenMatches(received: string, expected: string): boolean {
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
