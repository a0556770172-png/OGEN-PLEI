import { NextResponse } from "next/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { KOFI } from "@/lib/constants";
import { proMaxPatch, notifyProMaxGranted } from "@/lib/proMax";
import { extractKofiCode, tokenMatches } from "@/lib/payments/kofi";
import { extractOrderCode, recordPaidOrder } from "@/lib/payments/orders";

// webhook של Ko-fi. קוד OGEN- בהודעה -> PRO MAX. קוד APP- -> רכישת אפליקציה בתשלום.
// Ko-fi שולח form-urlencoded עם שדה data (JSON). מאמתים verification_token מול משתנה סביבה.
export const dynamic = "force-dynamic";

async function readPayload(request: Request): Promise<Record<string, any> | null> {
  const ct = request.headers.get("content-type") || "";
  if (ct.includes("application/json")) return request.json().catch(() => null);
  const form = await request.formData().catch(() => null);
  const raw = form?.get("data");
  if (typeof raw !== "string") return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const expected = process.env.KOFI_VERIFICATION_TOKEN;
  // בלי טוקן מוגדר לא מקבלים שום תרומה - אחרת כל אחד יכול לזייף PRO MAX.
  if (!expected) return NextResponse.json({ error: "not configured" }, { status: 503 });

  const payload = await readPayload(request);
  if (!payload) return NextResponse.json({ error: "bad payload" }, { status: 400 });
  if (typeof payload.verification_token !== "string" || !tokenMatches(payload.verification_token, expected)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  // ל-Ko-fi יש כתובת webhook אחת. תשלום עם קוד של עוגנסקופ (SCOPE-XXXX-XXXX) מועבר לשם כמו שהוא.
  if (/SCOPE-[A-Z2-9]{4}-[A-Z2-9]{4}/i.test(String(payload.message || ""))) {
    try {
      const r = await fetch("https://ogenscoop.com/webhook/kofi", {
        method: "POST",
        body: new URLSearchParams({ data: JSON.stringify(payload) }),
        signal: AbortSignal.timeout(15000)
      });
      return NextResponse.json({ ok: r.ok, forwarded: "ogenscoop" }, { status: r.ok ? 200 : 502 });
    } catch {
      return NextResponse.json({ error: "forward failed" }, { status: 502 });
    }
  }
  // Ko-fi מסמן תרומה חד-פעמית כ-"Tip" (בדף ההגדרות של ה-webhook). "Donation" נתמך לגיבוי.
  if (payload.type !== "Tip" && payload.type !== "Donation") return NextResponse.json({ ok: true, ignored: true });

  const txId = String(payload.kofi_transaction_id || "");
  if (!txId) return NextResponse.json({ error: "missing transaction id" }, { status: 400 });

  const admin = createAdminSupabase();
  const orderCode = extractOrderCode(payload.message);
  const code = orderCode ?? extractKofiCode(payload.message);
  const amount = Number(payload.amount);
  const currency = String(payload.currency || "");

  // רושמים את התרומה קודם: מזהה העסקה הוא מפתח ייחודי, כך שאותה תרומה לא תטופל פעמיים.
  const { error: insErr } = await admin.from("kofi_donations").insert({
    kofi_transaction_id: txId,
    claim_code: code,
    amount: String(payload.amount ?? ""),
    currency,
    from_name: typeof payload.from_name === "string" ? payload.from_name.slice(0, 100) : null,
    status: "received"
  });
  if (insErr) {
    if ((insErr as { code?: string }).code !== "23505") return NextResponse.json({ error: "db" }, { status: 500 });
    // תשלום על אפליקציה שנקלט ולא טופל (תקלה באמצע) - מטפלים שוב. סגירת ההזמנה בטוחה לקריאה חוזרת.
    const { data: prev } = await admin.from("kofi_donations").select("status").eq("kofi_transaction_id", txId).maybeSingle();
    if (!(orderCode && prev?.status === "received")) return NextResponse.json({ ok: true, duplicate: true });
  }

  const finish = async (status: string, profileId: string | null = null) => {
    await admin.from("kofi_donations").update({ status, profile_id: profileId }).eq("kofi_transaction_id", txId);
    return NextResponse.json({ ok: true, status });
  };

  // רכישת אפליקציה: הסכום נבדק מול מחיר ההזמנה.
  if (orderCode) {
    if (currency !== KOFI.currency || !(amount > 0)) return finish("app_wrong_currency");
    try {
      const { data: order, error: orderErr } = await admin.from("orders").select("id, buyer_id").eq("pay_code", orderCode).maybeSingle();
      if (orderErr) throw orderErr;
      if (!order) return finish("app_unknown_code");

      // מחברים את התשלום להזמנה וסוכמים את כל התשלומים שלה - כך אפשר להשלים תשלום חסר עם אותו קוד.
      const { error: linkErr } = await admin.from("kofi_donations").update({ order_id: order.id }).eq("kofi_transaction_id", txId);
      if (linkErr) throw linkErr;
      const { data: parts, error: partsErr } = await admin.from("kofi_donations").select("amount").eq("order_id", order.id).eq("currency", KOFI.currency).neq("status", "resolved");
      if (partsErr) throw partsErr;
      const total = (parts ?? []).reduce((s, d) => s + Math.round(Number(d.amount) * 100), 0);

      let outcome: string = await recordPaidOrder(order.id, total, txId);
      if (outcome === "already") {
        // קריאה חוזרת של Ko-fi על תשלום שכבר נסגר (לא תשלום נוסף) - אם הסך לא עבר את מה שנרשם בהזמנה.
        const { data: now, error: nowErr } = await admin.from("orders").select("status, paid_cents").eq("id", order.id).single();
        if (nowErr) throw nowErr;
        if (now.status === "paid" && total <= (now.paid_cents ?? 0)) outcome = "paid";
      }
      if (outcome === "paid") {
        await admin.from("kofi_donations").update({ status: "app_paid" }).eq("order_id", order.id).eq("status", "app_underpaid");
      }
      return finish(`app_${outcome}`, order.buyer_id);
    } catch (e: any) {
      // התרומה נשארת "received": קריאה חוזרת של Ko-fi תטפל בה, ועד אז היא מוצגת למנהל.
      console.error("kofi order failed:", e?.message);
      return NextResponse.json({ error: "db" }, { status: 500 });
    }
  }

  if (currency !== KOFI.currency || !(amount >= KOFI.minAmountUsd)) return finish("too_small_or_wrong_currency");
  if (!code) return finish("no_code");

  // הקוד נצרך באופן אטומי: רק קריאה אחת מצליחה לסמן אותו כמנוצל.
  const nowIso = new Date().toISOString();
  const { data: claimed } = await admin
    .from("kofi_claims")
    .update({ used_at: nowIso })
    .eq("code", code)
    .is("used_at", null)
    .gt("expires_at", nowIso)
    .select("profile_id");
  if (!claimed?.length) return finish("invalid_or_used_code");

  const profileId: string = claimed[0].profile_id;
  const { data: profile } = await admin.from("profiles").select("is_pro_max, pro_max_status").eq("id", profileId).single();
  if (profile?.is_pro_max) return finish("already_pro_max", profileId);
  // מנהל שהסיר PRO MAX מהחשבון לא יחזור אוטומטית בגלל תרומה - מחכה לבדיקה ידנית.
  if (profile?.pro_max_status === "revoked") return finish("revoked_needs_review", profileId);

  await admin.from("profiles").update(proMaxPatch("granted")).eq("id", profileId);
  await notifyProMaxGranted(profileId).catch(() => {});
  return finish("granted", profileId);
}
