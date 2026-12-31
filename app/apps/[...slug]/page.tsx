import { Suspense, cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound, redirect, permanentRedirect } from "next/navigation";
import { cookies } from "next/headers";
import dynamicImport from "next/dynamic";
import { getAppByKey, getApprovedAppByKeyCached, getIconUrl } from "@/lib/apps-data";
import { memo } from "@/lib/memo";
import { assignSlug } from "@/lib/appSlug";
import { appPath } from "@/lib/appPath";
import { isApk } from "@/lib/appKind";
import { SITE_URL } from "@/lib/siteUrl";
import ScreenshotsButton from "@/components/ScreenshotsButton";
import { getCategoriesServer } from "@/lib/categories";
import { formatFileSize } from "@/lib/format";
import StatusBadge from "@/components/StatusBadge";
import DownloadButton from "@/components/DownloadButton";
import BuyAppButton from "@/components/BuyAppButton";
import { businessTrackReleased, isBusinessTrackVisible } from "@/lib/businessTrack";
import { hasBought } from "@/lib/payments/orders";
import ReportsMenu from "@/components/ReportsMenu";
import AppLikeButton from "@/components/AppLikeButton";
import TopAdStrip from "@/components/TopAdStrip";
import AppReviews from "@/components/AppReviews";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/profile";
import { isStaff } from "@/lib/auth-helpers";
import { isAppHolder } from "@/lib/partners";
import DeveloperCredit from "@/components/DeveloperCredit";
import NotifyButton from "@/components/NotifyButton";
import UpdateAppButton from "@/components/UpdateAppButton";
import UpdatedBadge from "@/components/UpdatedBadge";
import AppSourceTag from "@/components/AppSourceTag";
import { Package, User, Calendar, HardDrive, Flag, Smartphone, Wifi, WifiOff, HelpCircle, Pencil } from "lucide-react";

export const dynamic = "force-dynamic";

// תגית "אופליין/אונליין" - אותו לוגיקה גם ל-badge בדף הפרטים וגם לכל מקום דומה שירצה להשתמש בה.
const OFFLINE_SUPPORT_LABEL: Record<string, { label: string; icon: typeof Wifi }> = {
  offline: { label: "פועלת גם אופליין", icon: WifiOff },
  online: { label: "חייבת אינטרנט", icon: Wifi },
  unknown: { label: "תמיכה באופליין לא ידועה", icon: HelpCircle }
};

// הכתובת: /apps/<slug> (slug יכול להכיל לוכסן: UserName/myapp), או /apps/<id> בקישורים ישנים.
// הסיומת /update פותחת את עמוד "עדכן את האפליקציה". הכתובת הקנונית היא תמיד ה-slug -
// כל כתובת אחרת (id ישן, אותיות גדולות וכו') מופנית אליה בהפניה קבועה (בעיקר לטובת גוגל).
function parseSlugParam(segments: string[]): { key: string; isUpdate: boolean } {
  const decoded = segments.map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });
  const isUpdate = decoded.length > 1 && decoded[decoded.length - 1] === "update";
  const parts = isUpdate ? decoded.slice(0, -1) : decoded;
  return { key: parts.join("/"), isUpdate };
}

// טופס ההעלאה (900 שורות + אנימציות) נחוץ רק בעמוד "עדכן את האפליקציה" - נטען בנפרד, ולא
// כחלק מה-JavaScript של כל צפייה בעמוד אפליקציה.
const AppUploadForm = dynamicImport(() => import("@/components/AppUploadForm"));

// אורח - מהמטמון הקצר המשותף; מחובר - שליפה טרייה (ראו getApprovedAppByKeyCached).
const loadApp = cache(async (key: string) => {
  const guest = !cookies().getAll().some((c) => c.name.startsWith("sb-ogenplay-auth-token"));
  if (guest) {
    const cached = await getApprovedAppByKeyCached(key);
    if (cached) return { ...cached };
  }
  return getAppByKey(key);
});

export async function generateMetadata({ params }: { params: { slug: string[] } }): Promise<Metadata> {
  const { key, isUpdate } = parseSlugParam(params.slug);
  const app = await loadApp(key);
  if (!app || app.status !== "approved" || isUpdate) return { robots: { index: false } };
  const desc = app.short_description || `הורדת ${app.name} בעוגן פליי - מאגר אפליקציות ותוכנות מאובטח.`;
  const iconUrl = await getIconUrl(app.icon_key);
  return {
    title: `${app.name} - הורדה`,
    description: desc,
    alternates: { canonical: appPath(app) },
    openGraph: { title: app.name, description: desc, type: "website", ...(iconUrl ? { images: [{ url: iconUrl }] } : {}) }
  };
}

export default async function AppDetailPage({ params }: { params: { slug: string[] } }) {
  const { key, isUpdate } = parseSlugParam(params.slug);
  const app = await loadApp(key);
  if (!app) notFound();

  // אפליקציה ישנה בלי slug - יוצרים עכשיו, ומעבירים לכתובת הקריאה.
  if (!app.slug) {
    app.slug = await assignSlug(app.id);
  }
  const canonical = appPath(app) + (isUpdate ? "/update" : "");
  if (app.slug && key !== app.slug) permanentRedirect(canonical);

  if (isUpdate) {
    // "עדכן את האפליקציה" - עמוד העלאת גרסה חדשה לאפליקציה ציבורית (כל משתמש מחובר).
    if (app.status !== "approved" || app.source !== "public_suggestion") redirect(appPath(app));
    const { user: updateUser } = await getCurrentProfile();
    if (!updateUser) redirect(`/login?redirect=${encodeURIComponent(canonical)}`);
    return (
      <Suspense fallback={null}>
        <AppUploadForm mode="update" targetApp={app} />
      </Suspense>
    );
  }

  // ארבע הקריאות הבאות לא תלויות זו בזו (approvedReports צריך רק את app.id, שכבר יש לנו) -
  // מריצים במקביל במקום בזו אחר זו.
  const admin = createAdminSupabase();
  const [iconUrl, categories, { user, profile }, { data: approvedReports }] = await Promise.all([
    getIconUrl(app.icon_key),
    getCategoriesServer(),
    getCurrentProfile(),
    // דיווחים מאושרים בלבד - שקיפות למשתמשים על בעיות שצוות הפיקוח אישר שהן אמיתיות.
    // ציבורי וזהה לכל הגולשים - נשמר כמה שניות במקום שאילתה בכל צפייה
    memo(`app-reports:${app.id}`, 15_000, async () =>
      admin
        .from("app_reports")
        .select("id, reason, reviewed_at")
        .eq("app_id", app.id)
        .eq("status", "approved")
        .order("reviewed_at", { ascending: false })
    )
  ]);
  // צוות (מנהל/פיקוח) - וגם הבעלים עצמו - יכולים לערוך את פוסט הפרסום ישירות מכאן.
  const canEditPost = !!profile && (isStaff(profile) || isAppHolder(app, user?.id));

  // מנוי התראות לגרסה חדשה - רק לאפליקציה פרטית מאושרת, ורק אם המשתמש לא הבעלים. תלוי ב-user
  // שרק עכשיו ידוע, אז לא יכול להיכנס לאצווה המקבילה למעלה.
  const canNotify = !!user && app.status === "approved" && app.source !== "public_suggestion" && !isAppHolder(app, user.id);
  let notifySubscribed = false;
  if (canNotify) {
    const { count } = await admin
      .from("notification_subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("type", "app")
      .eq("target_id", app.id);
    notifySubscribed = (count ?? 0) > 0;
  }
  const category = categories.find((c) => c.value === app.category)?.label ?? app.category;
  const isPaused = app.download_paused || (app.download_paused_until ? new Date(app.download_paused_until).getTime() > Date.now() : false);
  // עד לשחרור המסלול העסקי, אפליקציה בתשלום גלויה רק למנהל ולבעלים שלה.
  // מי שקנה ממשיך לראות את מה שקנה גם אם האפליקציה הוסרה או שהמסלול הוסתר.
  const bought = app.price_cents != null && !!user && (await hasBought(app.id, user.id));
  if (app.price_cents != null && !bought && !isAppHolder(app, user?.id) && !isBusinessTrackVisible(profile, await businessTrackReleased())) notFound();

  // נתוני תוכנה מובנים (JSON-LD) לאפליקציות מאושרות - כך גוגל מזהה את שם האפליקציה כתוכנה
  // ויכול להציג אותה בתוצאות החיפוש לפי השם. רק לדפים שנכנסים לאינדקס (מאושרים).
  const appJsonLd =
    app.status === "approved"
      ? {
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: app.name,
          description: app.short_description || `הורדת ${app.name} בעוגן פליי.`,
          url: `${SITE_URL}${appPath(app)}`,
          applicationCategory: "Application",
          ...(isApk(app) ? { operatingSystem: "Android" } : {}),
          ...(app.min_android_version ? { softwareRequirements: app.min_android_version } : {}),
          // גוגל דורש כתובת תמונה מלאה (עם דומיין), ו-iconUrl הוא נתיב יחסי.
          ...(iconUrl ? { image: iconUrl.startsWith("http") ? iconUrl : `${SITE_URL}${iconUrl}` } : {}),
          offers: {
            "@type": "Offer",
            price: app.price_cents ? (app.price_cents / 100).toFixed(2) : "0",
            priceCurrency: "USD",
            availability: app.sales_frozen_at ? "https://schema.org/OutOfStock" : "https://schema.org/InStock"
          },
          publisher: { "@type": "Organization", name: "עוגן פליי", url: SITE_URL }
        }
      : null;

  return (
    <div className="mx-auto max-w-4xl">
      <TopAdStrip />
      {appJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(appJsonLd).replace(/</g, "\\u003c") }}
        />
      )}
      <div className="card overflow-hidden p-6 sm:p-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
          <div className="relative mx-auto flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-3xl bg-surface2 ring-1 ring-border sm:mx-0">
            {iconUrl ? (
              <Image src={iconUrl} alt={app.name} fill sizes="112px" priority className="object-cover" />
            ) : (
              <Package className="h-12 w-12 text-primary-light" />
            )}
          </div>
          <div className="min-w-0 flex-1 text-center sm:text-right">
            <div className="mb-2 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <h1 className="text-2xl font-black text-white sm:text-3xl">{app.name}</h1>
              <StatusBadge status={app.status} />
              <AppSourceTag source={app.source} />
              <UpdatedBadge lastUpdatedAt={app.last_updated_at} />
            </div>
            <p className="mb-4 text-gray-400">{app.short_description}</p>
            <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-gray-500 sm:justify-start">
              <DeveloperCredit app={app} prefix='הועלה ע"י' />
              <span className="inline-flex items-center gap-1"><HardDrive className="h-3.5 w-3.5" /> {formatFileSize(app.file_size_bytes)}</span>
              <span className="inline-flex items-center gap-1"><Calendar className="h-3.5 w-3.5" /> גרסה {app.version}</span>
              <span>{category}</span>
              {app.min_android_version && (
                <span className="inline-flex items-center gap-1"><Smartphone className="h-3.5 w-3.5" /> {app.min_android_version}</span>
              )}
              {app.offline_support && OFFLINE_SUPPORT_LABEL[app.offline_support] && (
                <span className="inline-flex items-center gap-1">
                  {(() => {
                    const Icon = OFFLINE_SUPPORT_LABEL[app.offline_support].icon;
                    return <Icon className="h-3.5 w-3.5" />;
                  })()}
                  {OFFLINE_SUPPORT_LABEL[app.offline_support].label}
                </span>
              )}
            </div>
            {app.developer_name && (
              <p className="mt-1.5 text-xs text-gray-500">מפתח/חברת הפיתוח המקורית: <span className="text-gray-300">{app.developer_name}</span></p>
            )}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              {(() => {
                const extra = (
                  <>
                    <ReportsMenu appId={app.id} />
                    <AppLikeButton appId={app.id} />
                  </>
                );
                const download = (
                  <DownloadButton appId={app.id} slug={app.slug} status={bought ? "approved" : app.status} downloadsCount={app.downloads_count} isPaused={isPaused && !bought} extra={extra} />
                );
                if (app.price_cents == null || (app.status !== "approved" && !bought)) return download;
                return (
                  <BuyAppButton
                    appId={app.id}
                    priceCents={app.price_cents}
                    frozen={!!app.sales_frozen_at}
                    deliveryType={app.delivery_type ?? "file"}
                    canDownload={canEditPost}
                    download={download}
                    extra={extra}
                  />
                );
              })()}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <ScreenshotsButton keys={app.screenshot_keys} videoKey={app.video_key} appName={app.name} />
              {app.status === "approved" && app.source === "public_suggestion" && <UpdateAppButton appId={app.id} />}
              {canNotify && (
                <NotifyButton
                  type="app"
                  targetId={app.id}
                  label="קבל התראה על גרסה חדשה"
                  subscribed={notifySubscribed}
                  size="sm"
                />
              )}
              {canEditPost && (
                <Link
                  href={`/dashboard/developer/apps/${app.id}/edit`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-gold/40 bg-gold/10 px-3 py-1.5 text-xs font-bold text-gold transition hover:bg-gold/20"
                >
                  <Pencil className="h-3.5 w-3.5" /> עריכת פוסט הפרסום
                </Link>
              )}
            </div>
          </div>
        </div>

        {app.description_html && (
          <div className="mt-8 border-t border-border pt-6">
            <h2 className="mb-3 text-lg font-bold text-white">תיאור מלא</h2>
            <div className="rich-content text-gray-300" dangerouslySetInnerHTML={{ __html: app.description_html }} />
          </div>
        )}

        {approvedReports && approvedReports.length > 0 && (
          <div className="mt-8 border-t border-border pt-6">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-white">
              <Flag className="h-4 w-4 text-red-400" /> דיווחים מאושרים על האפליקציה
            </h2>
            <div className="flex flex-col gap-2">
              {approvedReports.map((r) => (
                <div key={r.id} className="rounded-xl border border-red-500/20 bg-red-500/5 px-4 py-3 text-sm text-gray-300">
                  {r.reason}
                </div>
              ))}
            </div>
          </div>
        )}

        <AppReviews appId={app.id} viewerIsStaff={!!profile && isStaff(profile)} />
      </div>
    </div>
  );
}
