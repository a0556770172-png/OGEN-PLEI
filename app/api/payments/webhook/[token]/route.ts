import { NextResponse } from "next/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { getPaymentProvider } from "@/lib/payments/provider";
import { recordPaidOrder, recordRefund } from "@/lib/payments/orders";
import { tokenMatches } from "@/lib/payments/kofi";

// webhook של חברת הסליקה. Grow לא מתעד חתימה, לכן הכתובת כוללת טוקן סודי בנתיב (GROW_WEBHOOK_TOKEN).
export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: { token: string } }) {
  const expected = process.env.GROW_WEBHOOK_TOKEN;
  if (!expected || !tokenMatches(params.token, expected)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const provider = getPaymentProvider();
  if (!provider) return NextResponse.json({ error: "not configured" }, { status: 503 });

  let event;
  try {
    event = await provider.parseWebhook(request);
  } catch {
    return NextResponse.json({ error: "invalid event" }, { status: 400 });
  }
  if (!event) return NextResponse.json({ ok: true, ignored: true });

  if (event.type === "paid") {
    const outcome = await recordPaidOrder(event.orderId, event.providerFeeAgorot, event.amountAgorot, event.providerRef);
    return NextResponse.json({ ok: true, outcome });
  }
  if (event.type === "failed") {
    const admin = createAdminSupabase();
    await admin.from("orders").update({ status: "failed" }).eq("id", event.orderId).eq("status", "pending");
    return NextResponse.json({ ok: true });
  }
  if (event.type === "refunded") {
    const outcome = await recordRefund(event.orderId);
    return NextResponse.json({ ok: true, outcome });
  }
  return NextResponse.json({ ok: true, ignored: true });
}
