import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/profile";
import {
  getReviewQueueApps,
  getAllAppsForAdmin,
  getAllProfiles,
  getPendingProRequests,
  getPendingSuggestionsCount,
  getTicketsNeedingReplyCount,
  getPendingDeletionRequests,
  getOpenAutoApprovedCouncilCount,
  getBanAppeals,
  getReferralEvents,
  getPendingVersionProposalsCount,
  getPendingDuplicateReportsCount,
  getPendingCommunityReviewCount
} from "@/lib/admin-data";
import { getSiteSettingsServer } from "@/lib/settings";
import { getSiteReviews } from "@/lib/siteReviews";
import { getForumModerationFeed } from "@/lib/forum";
import AdminDashboardClient from "@/components/AdminDashboardClient";

export const dynamic = "force-dynamic";

export default async function AdminDashboard() {
  const { user, profile } = await getCurrentProfile();
  if (!user || !profile) redirect("/login");
  if (profile.role !== "admin") redirect("/");

  const [apps, allApps, profiles, proRequests, suggestionsPendingCount, ticketsNeedingReplyCount, deletionRequests, councilAutoApprovedCount, siteSettings, banAppeals, referralEvents, versionProposalsCount, duplicatesCount, communityReviewCount, siteReviewsData, forumPosts] =
    await Promise.all([
      getReviewQueueApps(),
      getAllAppsForAdmin(),
      getAllProfiles(),
      getPendingProRequests(),
      getPendingSuggestionsCount(),
      getTicketsNeedingReplyCount(),
      getPendingDeletionRequests(),
      getOpenAutoApprovedCouncilCount(),
      getSiteSettingsServer(),
      getBanAppeals(),
      getReferralEvents(),
      getPendingVersionProposalsCount(),
      getPendingDuplicateReportsCount(),
      getPendingCommunityReviewCount(),
      // שתי אלה לא תלויות בשום דבר אחר כאן - נכנסות לאותה אצווה מקבילה (כמו שכבר נעשה בעמוד המנהל-קהילה)
      getSiteReviews({ includeHidden: true }),
      getForumModerationFeed()
    ]);

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-3xl font-black">פאנל ניהול</h1>
        <p className="text-gray-400">בדיקת אפליקציות ותוכנות, ניהול מפתחים ומשתמשים, אישורי PRO</p>
      </div>
      <AdminDashboardClient
        apps={apps}
        versionProposalsCount={versionProposalsCount}
        duplicatesCount={duplicatesCount}
        communityReviewCount={communityReviewCount}
        allApps={allApps}
        profiles={profiles}
        proRequests={proRequests}
        suggestionsPendingCount={suggestionsPendingCount}
        ticketsNeedingReplyCount={ticketsNeedingReplyCount}
        deletionRequests={deletionRequests}
        councilAutoApprovedCount={councilAutoApprovedCount}
        requireEmailVerification={siteSettings.require_email_verification}
        forumButtonVisible={siteSettings.forum_button_visible}
        businessTrackReleased={siteSettings.business_track_released}
        currentProfile={profile}
        banAppeals={banAppeals}
        referralEvents={referralEvents}
        siteReviews={siteReviewsData.reviews}
        forumPosts={forumPosts}
      />
    </div>
  );
}
