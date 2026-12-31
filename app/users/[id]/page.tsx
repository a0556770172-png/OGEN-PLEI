import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { Package, Calendar, Clock, StickyNote, Mail, MessagesSquare, Settings } from "lucide-react";
import { getPublicUserDetail } from "@/lib/users-data";
import { parseMitmachimUrl } from "@/lib/mitmachim";
import { getIconUrl } from "@/lib/apps-data";
import { getCurrentProfile } from "@/lib/profile";
import { isDmUnlocked } from "@/lib/dm-eligibility";
import { getFollowCounts, isFollowing, getFollowers, getFollowing } from "@/lib/follows";
import { createAdminSupabase } from "@/lib/supabase/admin";
import StatusBadge from "@/components/StatusBadge";
import { appPath } from "@/lib/appPath";
import DmButton from "@/components/DmButton";
import NotifyButton from "@/components/NotifyButton";
import FollowButton from "@/components/FollowButton";
import ProfileHeader from "@/components/profile/ProfileHeader";

export const dynamic = "force-dynamic";

function timeAgoLabel(dateStr: string | null) {
  if (!dateStr) return "מעולם לא";
  const diffMs = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 5) return "מחובר עכשיו";
  if (mins < 60) return `לפני ${mins} דקות`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `לפני ${hours} שעות`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `לפני ${days} ימים`;
  return new Date(dateStr).toLocaleDateString("he-IL");
}

export default async function PublicUserPage({ params }: { params: { id: string } }) {
  const { user: viewer, profile: viewerProfile } = await getCurrentProfile();
  const user = await getPublicUserDetail(params.id, viewerProfile);
  if (!user) notFound();

  const isDeveloper = user.role === "developer" || user.role === "admin";
  const appsWithIcons = await Promise.all(
    user.apps.map(async (app) => ({ app, iconUrl: await getIconUrl(app.icon_key) }))
  );

  const isSelf = !!viewer && viewer.id === user.id;
  const viewerCanActOnOther = !!viewer && !isSelf;

  // ברגע שידוע מי הצופה, חמש הקריאות הבאות לא תלויות זו בזו - כולן רק צריכות את
  // viewer.id/user.id - אז מריצים את כולן במקביל במקום בזו אחר זו.
  const [canOpenDm, [followCounts, followers, following], viewerFollows, followsDeveloperCount] = await Promise.all([
    viewerCanActOnOther ? isDmUnlocked(viewer.id) : Promise.resolve(false),
    Promise.all([getFollowCounts(user.id), getFollowers(user.id), getFollowing(user.id)]),
    viewerCanActOnOther ? isFollowing(viewer.id, user.id) : Promise.resolve(false),
    viewer && viewer.id !== user.id && isDeveloper
      ? createAdminSupabase()
          .from("notification_subscriptions")
          .select("id", { count: "exact", head: true })
          .eq("user_id", viewer.id)
          .eq("type", "developer")
          .eq("target_id", user.id)
          .then((r) => r.count ?? 0)
      : Promise.resolve(0)
  ]);
  // האם הצופה כבר רשום להתראות מהמפתח הזה
  const followsDeveloper = followsDeveloperCount > 0;

  const hasAbout = !!(user.notes || user.displayEmail || user.mitmachimUrl);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <ProfileHeader
        username={user.username}
        avatarUrl={user.avatarUrl}
        role={user.role}
        isModerator={user.is_moderator}
        isPro={user.is_pro}
        isProMax={user.is_pro_max}
        meta={
          <>
            <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4" /> {timeAgoLabel(user.lastSeenAt)}</span>
            <span className="inline-flex items-center gap-1.5"><Calendar className="h-4 w-4" /> באתר מאז {new Date(user.createdAt).toLocaleDateString("he-IL")}</span>
          </>
        }
        actions={
          isSelf ? (
            <Link href="/profile" className="btn-ghost text-sm"><Settings className="h-4 w-4" /> ניהול הפרופיל</Link>
          ) : viewer ? (
            <>
              <FollowButton targetUserId={user.id} initialFollowing={viewerFollows} />
              {canOpenDm && <DmButton targetUserId={user.id} />}
              {isDeveloper && (
                <NotifyButton type="developer" targetId={user.id} label="קבל התראות מהמפתח הזה" subscribed={followsDeveloper} />
              )}
            </>
          ) : null
        }
        stats={[
          { label: "מוניטין", value: user.points },
          ...(isDeveloper
            ? [
                { label: "אפליקציות", value: user.apps.length },
                { label: "הורדות", value: user.apps.reduce((n, a) => n + (a.downloads_count ?? 0), 0) }
              ]
            : [])
        ]}
        followersCount={followCounts.followers}
        followingCount={followCounts.following}
        followers={followers}
        following={following}
      />

      <div className={hasAbout && isDeveloper ? "grid grid-cols-1 items-start gap-6 md:grid-cols-[17rem_minmax(0,1fr)]" : "flex flex-col gap-6"}>
        {hasAbout && (
          <aside className="card flex flex-col gap-3 p-5">
            <h2 className="text-lg font-black text-white">אודות</h2>
            {user.notes && (
              <p className="flex items-start gap-2.5 text-sm text-gray-300"><StickyNote className="mt-0.5 h-4 w-4 shrink-0 text-primary-light" /> <span className="min-w-0 break-words">{user.notes}</span></p>
            )}
            {user.displayEmail && (
              <p className="flex items-start gap-2.5 text-sm text-gray-300"><Mail className="mt-0.5 h-4 w-4 shrink-0 text-primary-light" /> <span className="min-w-0 break-all">{user.displayEmail}</span></p>
            )}
            {user.mitmachimUrl && (() => {
              const handle = parseMitmachimUrl(user.mitmachimUrl).handle;
              return (
                <a
                  href={user.mitmachimUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="inline-flex items-center gap-1.5 self-start rounded-full border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary-light transition hover:bg-primary/20"
                >
                  <MessagesSquare className="h-3.5 w-3.5" /> מתמחים טופ{handle ? `: @${handle}` : ""}
                </a>
              );
            })()}
          </aside>
        )}

        {isDeveloper && (
          <section className="flex min-w-0 flex-col gap-3">
            <h2 className="text-lg font-black text-white">אפליקציות ותוכנות</h2>
          {appsWithIcons.length === 0 ? (
            <div className="card p-8 text-center text-gray-500">עדיין לא פורסמו אפליקציות או תוכנות מהמפתח הזה.</div>
          ) : (
            <div className="flex flex-col gap-3">{appsWithIcons.map(({ app, iconUrl }) => (
              <Link key={app.id} href={appPath(app)} className="card flex items-center gap-4 p-4 transition hover:ring-1 hover:ring-primary/40">
                <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-surface2 ring-1 ring-border">
                  {iconUrl ? (
                    <Image src={iconUrl} alt={app.name} fill sizes="48px" loading="lazy" className="object-cover" />
                  ) : (
                    <Package className="h-5 w-5 text-primary-light" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold text-white">{app.name}</p>
                    <StatusBadge status={app.status} />
                  </div>
                  <p className="text-xs text-gray-500">גרסה {app.version} · {app.downloads_count.toLocaleString("he-IL")} הורדות</p>
                </div>
              </Link>
            ))}</div>
          )}
          </section>
        )}
      </div>
    </div>
  );
}
