import Link from "next/link";
import { notFound } from "next/navigation";
import { getCachedUser } from "@/lib/auth-cache";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { onPremiumShelf } from "@/lib/payments/orders";
import { businessTrackReleased, isBusinessTrackVisible } from "@/lib/businessTrack";
import { usd } from "@/lib/payments/split";

export const metadata = { title: "אפליקציות פרימיום — עוגן פליי" };
// המדף מתעדכן לפי מכירות - לא נשמר בקאש.
export const dynamic = "force-dynamic";

// מדף האפליקציות בתשלום. עמוד נפרד לגמרי: החנות החינמית והעמודים הקיימים לא משתנים.
// כל עוד המסלול לא שוחרר, רק מנהל רואה את העמוד (לאחרים - 404).
export default async function PremiumPage() {
  const admin = createAdminSupabase();
  const user = await getCachedUser();
  const { data: profile } = user
    ? await admin.from("profiles").select("role").eq("id", user.id).single()
    : { data: null };
  if (!isBusinessTrackVisible(profile, await businessTrackReleased())) notFound();

  const { data } = await admin
    .from("apps")
    .select("id, name, short_description, price_cents, status, last_sale_at, reviewed_at, created_at, icon_key")
    .not("price_cents", "is", null)
    .eq("status", "approved")
    .order("last_sale_at", { ascending: false, nullsFirst: false })
    .limit(200);

  const shelf = (data ?? []).filter((a) => onPremiumShelf(a));

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8">
      <section className="text-center">
        <h1 className="text-4xl font-black">אפליקציות פרימיום</h1>
        <p className="mx-auto mt-4 max-w-xl text-lg text-gray-400">
          אפליקציות שמפתחים הציעו בתשלום. התשלום ב-PayPal או בכרטיס, בדף מאובטח. מספר הכרטיס לא מגיע לאתר.
        </p>
        <p className="mt-2 text-sm text-gray-500">
          האתר נשאר חינמי: כל האפליקציות והתוכנות החינמיות זמינות כמו תמיד.
        </p>
      </section>

      {shelf.length === 0 ? (
        <p className="text-center text-gray-400">אין כרגע אפליקציות פרימיום במדף.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {shelf.map((app) => (
            <li key={app.id} className="card flex flex-col gap-2 p-5">
              <Link href={`/apps/${app.id}`} className="text-xl font-bold text-white hover:underline">
                {app.name}
              </Link>
              {app.short_description && <p className="text-sm text-gray-400">{app.short_description}</p>}
              <p className="mt-auto font-black text-gold" dir="ltr">{usd(app.price_cents)}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
