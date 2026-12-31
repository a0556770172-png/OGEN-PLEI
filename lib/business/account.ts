import { createAdminSupabase } from "@/lib/supabase/admin";
import type { Profile } from "@/types/database";
import { getRequiredVersion } from "./agreementStore";

// PRO MAX + חשבון מפתח. המנהל פטור מ-PRO MAX כדי שיוכל לבדוק את המסלול.
export function canOpenBusiness(p: Pick<Profile, "role" | "is_pro_max">): boolean {
  return p.role === "admin" || (p.role === "developer" && !!p.is_pro_max);
}

export async function hasSignedAgreement(profileId: string): Promise<boolean> {
  const { data } = await createAdminSupabase()
    .from("business_agreements")
    .select("id")
    .eq("profile_id", profileId)
    .gte("version", await getRequiredVersion())
    .limit(1);
  return !!data?.length;
}

// חשבון עסקי פעיל: זכאי, פתח חשבון, וחתם על גרסה של ההסכם שעדיין תקפה.
export async function isActiveBusiness(p: Pick<Profile, "id" | "role" | "is_pro_max" | "is_business">): Promise<boolean> {
  return !!p.is_business && canOpenBusiness(p) && (await hasSignedAgreement(p.id));
}
