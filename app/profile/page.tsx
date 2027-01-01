import { redirect } from "next/navigation";
import { fetchAll } from "@/lib/fetchAll";
import { getCurrentProfile } from "@/lib/profile";
import BusinessEntry from "@/components/business/BusinessEntry";
import ProMaxBuyBox from "@/components/ProMaxBuyBox";
import { businessTrackReleased, isBusinessTrackVisible } from "@/lib/businessTrack";
import { getAvatarUrl } from "@/lib/avatar";
import { createServerSupabase } from "@/lib/supabase/server";
import { planFor, PRO_MAX } from "@/lib/constants";
import Link from "next/link";
import { Rocket, MessageSquareText, History, Star, User as UserIcon, ExternalLink, Terminal, LayoutDashboard, BarChart3, Bell, Gift, ShieldCheck, Calendar } from "lucide-react";
import ProfileHeader from "@/components/profile/ProfileHeader";
import ProfileTabs, { type ProfileTab } from "@/components/profile/ProfileTabs";
import AvatarUploadForm from "@/components/AvatarUploadForm";
import DeveloperAppsPanel from "@/components/DeveloperAppsPanel";
import DeveloperStatsPanel from "@/components/DeveloperStatsPanel";
import ProfileTagsEditor from "@/components/ProfileTagsEditor";
import MitmachimConnect from "@/components/MitmachimConnect";
import NotificationsManager from "@/components/NotificationsManager";
import SecurityQuestion from "@/components/SecurityQuestion";
import ChangePasswordCard from "@/components/ChangePasswordCard";
import ReferralCard from "@/components/ReferralCard";
import { getReferralStats } from "@/lib/referral";
import { getFollowCounts, getFollowers, getFollowing } from "@/lib/follows";
import { getDeveloperContributionCount, DM_UNLOCK_THRESHOLD } from "@/lib/dm-eligibility";
import type { AppRow } from "@/types/database";
import { getQualifiedDownloads, grantProMaxIfEarned, proMaxPatch } from "@/lib/proMax";

export const dynamic = "force-dynamic";

function SectionHeader({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="px-1">
      <h2 className="text-lg font-black text-white">{title}</h2>
      {hint && <p className="mt-0.5 text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

export default async function ProfilePage() {
  const { user, profile } = await getCurrentProfile();
  const businessVisible = isBusinessTrackVisible(profile, await businessTrackReleased());
  if (!user || !profile) redirect("/login");

  const avatarUrl = await getAvatarUrl(profile.avatar_key, profile.role);
  const isDeveloper = profile.role === "developer" || profile.role === "admin";

  let apps: AppRow[] = [];
  let proAdminMessage: string | null = null;
  let uniqueDownloadersByApp: Record<string, number> = {};
  if (isDeveloper) {
    const supabase = createServerSupabase();
    const { data } = await supabase
      .from("apps")
      .select("*, developer:profiles!apps_developer_id_fkey(username), partner:profiles!apps_partner_id_fkey(username)")
      .or(`developer_id.eq.${user.id},partner_id.eq.${user.id}`)
      .neq("status", "archived")
      .order("created_at", { ascending: false });
    apps = (data as AppRow[]) ?? [];

    // כמה משתמשים *ייחודיים* הורידו כל אפליקציה - להבדיל מ-downloads_count שסופר כל הורדה
    // בנפרד (אותו משתמש שהוריד כמה פעמים, או גרסאות שונות, נספר כל פעם מחדש שם). נספר
    // ב-JS ולא ב-SQL כי בהיקף האתר הזה זה זול, ולא דורש migration/RPC ייעודי רק בשביל זה.
    if (apps.length > 0) {
      const { data: events } = await fetchAll<{ app_id: string; user_id: string }>((from, to) =>
        supabase
          .from("download_events")
          .select("app_id, user_id")
          .in("app_id", apps.map((a) => a.id))
          .order("id")
          .range(from, to)
      );
      const seen = new Map<string, Set<string>>();
      for (const ev of events ?? []) {
        if (!seen.has(ev.app_id)) seen.set(ev.app_id, new Set());
        seen.get(ev.app_id)!.add(ev.user_id);
      }
      uniqueDownloadersByApp = Object.fromEntries([...seen.entries()].map(([appId, users]) => [appId, users.size]));
    }

    const { data: lastProRequest } = await supabase
      .from("pro_requests")
      .select("admin_message, status")
      .eq("developer_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    // אחרי שהחשבון כבר PRO, התשובה האוטומטית שנשמרה על בקשה ממתינה כבר לא רלוונטית
    const outdated = profile.is_pro && lastProRequest?.status !== "approved";
    proAdminMessage = outdated ? null : lastProRequest?.admin_message ?? null;
  }

  // PRO MAX: מי שעוד אין לו רואה כמה הורדות מזכות נצברו. אם כבר עבר את הסף (למשל חשבון חסום
  // שהוסר מהספירה, או בדיקה שנכשלה בזמן הורדה) - המסלול ניתן כאן.
  let qualifiedDownloads: number | null = null;
  if (isDeveloper && !profile.is_pro_max && profile.pro_max_status !== "revoked") {
    qualifiedDownloads = await getQualifiedDownloads(user.id);
    if (qualifiedDownloads !== null && qualifiedDownloads >= PRO_MAX.downloads && (await grantProMaxIfEarned(user.id, qualifiedDownloads))) {
      Object.assign(profile, proMaxPatch("earned"));
    }
  }

  const plan = planFor(profile);
  // הקריאות הבאות לא תלויות זו בזו - כולן צריכות רק את user.id, אז מריצים במקביל
  // במקום בזו אחר זו. dmUnlocked מחושב מקומית מ-contributionCount וה-role שכבר יש לנו ב-profile,
  // בלי לקרוא שוב ל-isDmUnlocked (שהיה שואל מה-DB את אותו profile.role וסופר שוב contributionCount).
  const [contributionCount, referralStats, followCounts, followers, following] = await Promise.all([
    getDeveloperContributionCount(user.id),
    getReferralStats(user.id),
    getFollowCounts(user.id),
    getFollowers(user.id),
    getFollowing(user.id)
  ]);
  const dmUnlockedByRole = profile.role === "admin" || profile.is_moderator || profile.is_pro;
  const dmUnlocked = dmUnlockedByRole || contributionCount >= DM_UNLOCK_THRESHOLD;

  const tabs: ProfileTab[] = [
    { id: "main", label: "ראשי", icon: <LayoutDashboard className="h-4 w-4" />, content: (<>
      {/* ---- ג'וקר (אם קיים) ---- */}
      {profile.size_override_mb && (
        <div className="card flex w-full items-center gap-4 border border-gold/40 bg-gold/5 p-6">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gold/15 text-gold">
            <Star className="h-5 w-5 fill-gold" />
          </div>
          <div className="flex-1">
            <p className="font-bold text-gold">יש לך ג'וקר! 🃏</p>
            <p className="text-sm text-gray-400">
              המנהל נתן לך אפשרות חד-פעמית להעלות אפליקציה או תוכנה אחת בגודל של עד{" "}
              <b className="text-white">{profile.size_override_mb}MB</b> - גם בהעלאה פרטית מהדשבורד וגם בהצעת
              אפליקציה ציבורית, מעבר למכסה הרגילה שלך. ברגע שתעלה קובץ שחורג מהמכסה הרגילה, הג'וקר ינוצל
              ויתבטל אוטומטית.
            </p>
          </div>
        </div>
      )}

      {/* ---- המסלול העסקי (מנהל בלבד עד לשחרור) ---- */}
      {businessVisible && <BusinessEntry isDeveloper={isDeveloper} isBusiness={!!profile.is_business} isProMax={!!profile.is_pro_max || profile.role === "admin"} />}

      {/* ---- אזור מפתח ---- */}
      {isDeveloper ? (
        <section className="flex flex-col gap-3">
          <SectionHeader title="האפליקציות והתוכנות שלי" hint="ניהול, גרסאות, ומעקב מוניטין" />
          <DeveloperAppsPanel
            apps={apps}
            points={profile.points}
            isPro={profile.is_pro}
            isProMax={!!profile.is_pro_max}
            bigUploadUsedAt={profile.pro_max_big_upload_used_at ?? null}
            qualifiedDownloads={qualifiedDownloads}
            proStatus={profile.pro_status}
            proAdminMessage={proAdminMessage}
            maxApps={plan.maxApps}
            developerUsername={profile.username}
            uniqueDownloadersByApp={uniqueDownloadersByApp}
          />
        </section>
      ) : (
        <section className="flex flex-col gap-3">
          <SectionHeader title="פרסום אפליקציות ותוכנות" />
          <div className="card flex flex-col items-center gap-3 p-6 text-center">
            <Rocket className="h-8 w-8 text-primary-light" />
            <div>
              <p className="font-bold text-white">רוצה לפרסם אפליקציות ותוכנות משלך?</p>
              <p className="text-sm text-gray-400">
                אפשר לשדרג את החשבון שלך למפתח בכמה שניות, ישירות מכאן - זה מאפשר עריכה והעלאת גרסאות בעתיד.
              </p>
            </div>
            <Link href="/profile/become-developer" className="btn-primary">
              <Rocket className="h-4 w-4" /> הרשמה כמפתח
            </Link>
            <p className="text-xs text-gray-500">
              רק רוצים להציע אפליקציה של מישהו אחר (כמו Waze) שכדאי שתהיה בחנות?{" "}
              <Link href="/suggest-app" className="font-bold text-primary-light hover:underline">
                הוספה למאגר הציבורי
              </Link>
            </p>
          </div>
        </section>
      )}

      {/* ---- PRO MAX בתרומה של 5$ (לכל מי שאין לו PRO MAX) ---- */}
      {!profile.is_pro_max && <ProMaxBuyBox />}

      <section className="flex flex-col gap-3">
        <SectionHeader title="צ'אט עם משתמשים" />
        <div className="card flex w-full flex-col gap-4 p-6">
          <div className="flex items-center gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary-light">
              <MessageSquareText className="h-5 w-5" />
            </div>
            <div className="flex-1">
              {dmUnlocked ? (
                <p className="text-sm text-gray-400">
                  {dmUnlockedByRole
                    ? "הצ'אט פתוח לך תמיד (PRO/צוות)."
                    : `הצ'אט פתוח לך! (${contributionCount} אפליקציות/הצעות שאושרו)`}
                </p>
              ) : (
                <p className="text-sm text-gray-400">
                  נפתח אוטומטית אחרי {DM_UNLOCK_THRESHOLD} אפליקציות/הצעות שאושרו (כרגע: {contributionCount}). פרטים
                  בעמוד <Link href="/about" className="text-primary-light hover:underline">ההסברים</Link>.
                </p>
              )}
            </div>
          </div>
          {dmUnlocked && (
            <div className="flex flex-wrap gap-2">
              <Link href="/users" className="btn-primary text-sm">
                <MessageSquareText className="h-4 w-4" /> התחל צ'אט
              </Link>
              <Link href="/messages" className="btn-ghost text-sm">
                <History className="h-4 w-4" /> צ'אט (היסטוריה)
              </Link>
            </div>
          )}
        </div>
      </section>
</>) },
    ...(isDeveloper ? [{ id: "stats", label: "סטטיסטיקות", icon: <BarChart3 className="h-4 w-4" />, content: (<>
<section className="flex flex-col gap-3">
          <SectionHeader title="סטטיסטיקות הורדות" hint="הורדות לפי גרסה, משתמשים ייחודיים ומגמה ב-30 הימים האחרונים" />
          <DeveloperStatsPanel
            apps={apps.map((a) => ({ id: a.id, name: a.name, version: a.version, downloads_count: a.downloads_count, status: a.status, icon_key: a.icon_key }))}
          />
</section>
</>) }] : []),
    { id: "details", label: "הפרטים שלי", icon: <UserIcon className="h-4 w-4" />, content: (<>
      <section className="flex flex-col gap-3">
        <SectionHeader title="הפרטים שלי" hint="תמונה, תגיות, וחיבור לפרופיל מתמחים טופ - מה שאחרים רואים עליכם" />
        <div className="card w-full p-6 sm:p-8">
          <AvatarUploadForm currentAvatarUrl={avatarUrl} username={profile.username} />
        </div>
        <ProfileTagsEditor
          initialNotes={profile.notes}
          initialDisplayEmail={profile.display_email}
          initialShowEmailTag={profile.show_email_tag}
        />
        <MitmachimConnect initialUrl={profile.mitmachim_url ?? null} />
      </section>
</>) },
    { id: "notifications", label: "התראות", icon: <Bell className="h-4 w-4" />, content: (<>
      <section className="flex flex-col gap-3">
        <SectionHeader title="התראות" hint="עדכונים על אפליקציות, גרסאות, בקשות קהילה ועוד" />
        <NotificationsManager />
      </section>
</>) },
    { id: "referrals", label: "הזמנת חברים", icon: <Gift className="h-4 w-4" />, content: (<>
      <section className="flex flex-col gap-3">
        <SectionHeader title="הזמנת חברים" hint="כל חבר שנרשם דרך הקישור שלכם = מוניטין וקרדיט העלאה" />
        <ReferralCard username={profile.username} stats={referralStats} />
      </section>
</>) },
    { id: "security", label: "אבטחה", icon: <ShieldCheck className="h-4 w-4" />, content: (<>
      <section className="flex flex-col gap-3">
        <SectionHeader title="אבטחה" hint="שינוי סיסמה ושאלת אבטחה לאיפוס עצמאי אם תשכחו" />
        <ChangePasswordCard />
        <SecurityQuestion />
      </section>
</>) },
  ];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <ProfileHeader
        username={profile.username}
        avatarUrl={avatarUrl}
        role={profile.role}
        isModerator={profile.is_moderator}
        isPro={profile.is_pro}
        isProMax={profile.is_pro_max}
        meta={<span className="inline-flex items-center gap-1.5"><Calendar className="h-4 w-4" /> באתר מאז {new Date(profile.created_at).toLocaleDateString("he-IL")}</span>}
        actions={
          <>
            {isDeveloper && (
              <Link href="/cli" className="btn-primary text-sm">
                <Terminal className="h-4 w-4" /> העלאה מהמחשב
              </Link>
            )}
            <Link href={`/users/${user.id}`} className="btn-ghost text-sm">
              <ExternalLink className="h-4 w-4" /> הפרופיל הציבורי
            </Link>
          </>
        }
        stats={[
          { label: "מוניטין", value: profile.points ?? 0 },
          ...(isDeveloper
            ? [
                { label: "אפליקציות", value: apps.length },
                { label: "הורדות", value: apps.reduce((n, a) => n + (a.downloads_count ?? 0), 0) }
              ]
            : [])
        ]}
        followersCount={followCounts.followers}
        followingCount={followCounts.following}
        followers={followers}
        following={following}
      />
      <ProfileTabs tabs={tabs} />
    </div>
  );
}
