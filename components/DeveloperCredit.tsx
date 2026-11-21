import Link from "next/link";
import { User, Users } from "lucide-react";

// קרדיט המפתח: שם המעלה, ואם האפליקציה שיתופית (ראו lib/partners.ts) - גם שם השותף, כל אחד
// עם קישור לפרופיל שלו. משמש בכרטיס, בחלונית ובעמוד האפליקציה.
type CreditApp = {
  developer_id: string;
  partner_id?: string | null;
  developer?: { username?: string | null } | null;
  partner?: { username?: string | null } | null;
};

export default function DeveloperCredit({
  app,
  prefix,
  stopPropagation = false,
  fallback = "מפתח"
}: {
  app: CreditApp;
  prefix?: string;
  stopPropagation?: boolean;
  fallback?: string;
}) {
  const devName = app.developer?.username || fallback;
  const partnerName = app.partner_id ? app.partner?.username || fallback : null;
  const linkClass = "transition hover:text-primary-light hover:underline";
  const stop = stopPropagation ? { onClick: (e: React.MouseEvent) => e.stopPropagation() } : {};

  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 gap-y-0.5">
      {partnerName ? <Users className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
      {prefix && <span>{prefix}</span>}
      <Link href={`/users/${app.developer_id}`} className={linkClass} {...stop}>{devName}</Link>
      {partnerName && app.partner_id && (
        <>
          <span>ו-</span>
          <Link href={`/users/${app.partner_id}`} className={linkClass} {...stop}>{partnerName}</Link>
          <span className="rounded-full bg-accent/15 px-1.5 py-0.5 text-[10px] font-bold text-accent" title="אפליקציה שיתופית - המוניטין מתחלק בין השותפים">שיתופית</span>
        </>
      )}
    </span>
  );
}
