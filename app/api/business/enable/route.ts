import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth-helpers";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { businessTrackReleased, isBusinessTrackVisible } from "@/lib/businessTrack";
import { agreementText } from "@/lib/business/agreement";
import { getCurrentAgreement } from "@/lib/business/agreementStore";
import { canOpenBusiness, hasSignedAgreement } from "@/lib/business/account";
import { cleanEmail, cleanPhone, cleanText } from "@/lib/business/validate";

const MAX_SIGNATURE_CHARS = 300_000;

// פתיחת חשבון עסקי: אישור של כל סעיף בנפרד, שם מלא, חתימה מצוירת וכתובת PayPal.
// הנוסח המלא נשמר יחד עם החתימה, כדי שתמיד יהיה ברור על מה חתמו.
export async function POST(request: Request) {
  const result = await requireProfile();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const { user, profile } = result;
  if (profile.banned) return NextResponse.json({ error: "החשבון שלך חסום" }, { status: 403 });

  if (!isBusinessTrackVisible(profile, await businessTrackReleased())) {
    return NextResponse.json({ error: "המסלול העסקי עדיין לא זמין" }, { status: 404 });
  }
  if (!canOpenBusiness(profile)) {
    return NextResponse.json({ error: "חשבון עסקי זמין רק לחשבון מפתח עם PRO MAX" }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const agreement = await getCurrentAgreement().catch(() => null);
  if (!agreement) return NextResponse.json({ error: "טעינת ההסכם נכשלה, נסו שוב" }, { status: 500 });
  if (body.version !== agreement.version) {
    return NextResponse.json({ error: "ההסכם התעדכן - רעננו את הדף וקראו את הנוסח החדש" }, { status: 409 });
  }
  const accepted = new Set(Array.isArray(body.accepted) ? body.accepted : []);
  if (!agreement.clauses.every((c) => accepted.has(c.id))) return NextResponse.json({ error: "יש לאשר כל סעיף בהסכם" }, { status: 400 });

  const fullName = cleanText(body.fullName, 100).replace(/\s+/g, " ");
  if (!/^[\p{L}'"׳״-]+(?: [\p{L}'"׳״-]+)+$/u.test(fullName)) {
    return NextResponse.json({ error: "יש להזין שם פרטי ושם משפחה" }, { status: 400 });
  }
  const phone = cleanPhone(body.phone);
  if (!phone) return NextResponse.json({ error: "מספר הטלפון לא תקין" }, { status: 400 });
  const signature = typeof body.signature === "string" ? body.signature : "";
  if (!/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(signature) || signature.length > MAX_SIGNATURE_CHARS) {
    return NextResponse.json({ error: "חסרה חתימה" }, { status: 400 });
  }
  const paypalEmail = cleanEmail(body.paypalEmail);
  if (!paypalEmail) return NextResponse.json({ error: "כתובת PayPal לא תקינה" }, { status: 400 });

  const admin = createAdminSupabase();
  if (!(await hasSignedAgreement(user.id))) {
    const { error } = await admin.from("business_agreements").insert({
      profile_id: user.id,
      username: profile.username,
      version: agreement.version,
      full_name: fullName,
      phone,
      signature_png: signature,
      accepted_clauses: agreement.clauses.map((c) => c.id),
      agreement_text: agreementText(agreement.version, agreement.clauses),
      ip: (request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0] || "").trim().slice(0, 60) || null,
      user_agent: (request.headers.get("user-agent") || "").slice(0, 300) || null
    });
    if (error) return NextResponse.json({ error: "שמירת החתימה נכשלה" }, { status: 500 });
  }
  const { error: accErr } = await admin
    .from("business_accounts")
    .upsert({ profile_id: user.id, paypal_email: paypalEmail, updated_at: new Date().toISOString() });
  if (accErr) return NextResponse.json({ error: "שמירת כתובת ה-PayPal נכשלה" }, { status: 500 });

  const { error } = await admin
    .from("profiles")
    .update({ is_business: true, business_enabled_at: profile.business_enabled_at ?? new Date().toISOString() })
    .eq("id", user.id);
  if (error) return NextResponse.json({ error: "פתיחת החשבון נכשלה" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
