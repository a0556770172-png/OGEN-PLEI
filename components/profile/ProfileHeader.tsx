import type { ReactNode } from "react";
import Image from "next/image";
import { User as UserIcon, ShieldCheck, Package } from "lucide-react";
import { PlanBadge } from "@/components/PlanBadge";
import FollowLists from "@/components/FollowLists";
import type { FollowUserRow } from "@/lib/follows";

// ראש הפרופיל, זהה בפרופיל האישי ובציבורי: רצועת רקע, תמונה, שם ותגיות, פעולות ושורת נתונים.
export default function ProfileHeader({
  username, avatarUrl, role, isModerator, isPro, isProMax, meta, actions, stats, followersCount, followingCount, followers, following
}: {
  username: string;
  avatarUrl: string | null;
  role: string;
  isModerator?: boolean | null;
  isPro?: boolean | null;
  isProMax?: boolean | null;
  meta?: ReactNode;
  actions?: ReactNode;
  stats: { label: string; value: number }[];
  followersCount: number;
  followingCount: number;
  followers: FollowUserRow[];
  following: FollowUserRow[];
}) {
  const tag = "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold";
  return (
    <header className="card overflow-hidden">
      <div className="h-24 bg-gradient-to-l from-primary/50 via-primary/20 to-accent/30 sm:h-32" />
      <div className="flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-end sm:px-7">
        <div className="relative -mt-12 flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface2 ring-4 ring-surface sm:-mt-14 sm:h-32 sm:w-32">
          {avatarUrl ? (
            <Image src={avatarUrl} alt={username} fill sizes="128px" className="object-cover" />
          ) : (
            <UserIcon className="h-11 w-11 text-primary-light" />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="break-words text-2xl font-black text-white">{username}</h1>
            {role === "admin" && <span className={`${tag} bg-red-500/15 text-red-400`}>מנהל</span>}
            {isModerator && <span className={`${tag} bg-primary/15 text-primary-light`}><ShieldCheck className="h-3.5 w-3.5" /> צוות פיקוח</span>}
            {(role === "developer" || role === "admin") && <span className={`${tag} bg-accent/15 text-accent`}><Package className="h-3.5 w-3.5" /> מפתח</span>}
            <PlanBadge isPro={isPro} isProMax={isProMax} />
          </div>
          {meta && <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-400">{meta}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div>}
      </div>
      <FollowLists stats={stats} followersCount={followersCount} followingCount={followingCount} followers={followers} following={following} />
    </header>
  );
}
