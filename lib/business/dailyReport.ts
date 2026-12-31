import { createAdminSupabase } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/fetchAll";
import { getSmsConfig, isConfigured, sendSms, SmsUnknownError } from "@/lib/yemotSms";
import { usd } from "@/lib/payments/split";
import { dailyReportDue, israelNow } from "./schedule";

// סיכום יומי ב-SMS למנהל: מה קרה באתר מאז הדוח הקודם.
export async function buildDailyReport(since: string): Promise<string> {
  const admin = createAdminSupabase();
  const head = { count: "exact" as const, head: true };
  const n = (r: { count: number | null }) => (r.count ?? 0).toLocaleString("en-US");
  const { day } = israelNow();

  const [users, totalUsers, downloads, visits, approved, pending, suggestions, reports, tickets, orders, ledger, donations] = await Promise.all([
    admin.from("profiles").select("id", head).gte("created_at", since),
    admin.from("profiles").select("id", head),
    admin.from("download_events").select("id", head).gte("created_at", since),
    admin.from("daily_site_visits").select("visits").eq("stat_date", new Date().toISOString().slice(0, 10)).maybeSingle(),
    admin.from("apps").select("id", head).eq("status", "approved").gte("reviewed_at", since),
    admin.from("apps").select("id", head).eq("status", "pending"),
    admin.from("app_suggestions").select("id", head).eq("status", "pending"),
    admin.from("app_reports").select("id", head).eq("status", "pending"),
    admin.from("tickets").select("id", head).eq("status", "open"),
    admin.from("orders").select("gross_cents, site_share_cents").eq("status", "paid").gte("paid_at", since).limit(1000),
    fetchAll<{ amount_cents: number }>((from, to) => admin.from("earnings_ledger").select("amount_cents").order("id").range(from, to)),
    admin.from("kofi_donations").select("amount, status").gte("received_at", since).limit(1000)
  ]);

  const sales = orders.data ?? [];
  const sum = (k: "gross_cents" | "site_share_cents") => sales.reduce((s: number, o: any) => s + (o[k] ?? 0), 0);
  const owed = (ledger.data ?? []).reduce((s, r) => s + r.amount_cents, 0);
  const proMax = (donations.data ?? []).filter((d) => d.status === "granted");
  const stuck = (donations.data ?? []).filter((d) => d.status !== "granted" && d.status !== "app_paid").length;

  const lines = [
    `עוגן פליי ${day.slice(8)}/${day.slice(5, 7)}`,
    `כניסות ${(visits.data?.visits ?? 0).toLocaleString("en-US")}, הורדות ${n(downloads)}`,
    `משתמשים חדשים ${n(users)} (סה"כ ${n(totalUsers)})`,
    `נקנו ${sales.length} ב-${usd(sum("gross_cents"))}, לאתר ${usd(sum("site_share_cents"))}`,
    `PRO MAX: ${proMax.length}`,
    `חוב למפתחים ${usd(owed)}`,
    `אושרו ${n(approved)}, ממתינות ${n(pending)}, הצעות ${n(suggestions)}`,
    `דיווחים ${n(reports)}, פניות ${n(tickets)}`
  ];
  if (stuck) lines.push(`תשלומים לבדיקה ידנית: ${stuck}`);
  return lines.join("\n");
}

export async function runDailyReport(): Promise<boolean> {
  if (!dailyReportDue()) return false;
  const cfg = await getSmsConfig();
  if (!isConfigured(cfg)) return false;
  const admin = createAdminSupabase();
  const { day } = israelNow();

  const { data: last } = await admin.from("daily_reports").select("sent_at").lt("day", day).order("day", { ascending: false }).limit(1);
  // תפיסת היום: המפתח הראשי מונע שליחה כפולה בין מופעי האתר.
  const { error } = await admin.from("daily_reports").insert({ day });
  if (error) return false;
  try {
    const message = await buildDailyReport(last?.[0]?.sent_at ?? new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
    await sendSms(cfg, message);
    await admin.from("daily_reports").update({ message }).eq("day", day);
    return true;
  } catch (e: any) {
    console.error("daily report failed:", e?.message);
    // משחררים את היום לניסיון נוסף רק אם בטוח שלא נשלח כלום.
    if (!(e instanceof SmsUnknownError)) await admin.from("daily_reports").delete().eq("day", day);
    return false;
  }
}
