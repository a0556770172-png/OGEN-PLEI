import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/profile";
import { getReviewQueueApps, getAllAppsForAdmin, getPendingSuggestionsCount, getTicketsNeedingReplyCount, getAllProfiles, getBanAppeals, getPendingVersionProposalsCount, getPendingDuplicateReportsCount, getPendingCommunityReviewCount } from "@/lib/admin-data";
import { getSiteReviews } from "@/lib/siteReviews";
import { getForumModerationFeed } from "@/lib/forum";
import ModeratorDashboardClient from "@/components/ModeratorDashboardClient";
import StaffAlertButton from "@/components/StaffAlertButton";

export const dynamic = "force-dynamic";

export default async function ModeratorDashboard() {
  const { user, profile } = await getCurrentProfile();
  if (!user || !profile) redirect("/login");
  // פיקוח הוא דגל (is_moderator) שמתווסף על גבי role - כך שמפתח/משתמש רגיל שהתמנה
  // לפיקוח מגיע לכאן, ולא מאבד את הגישה לאזור המפתח שלו אם יש לו כזה.
  if (!profile.is_moderator && profile.role !== "admin") redirect("/");

  const [apps, allApps, suggestionsPendingCount, ticketsNeedingReplyCount, profiles, banAppeals, siteReviews, forumPosts, versionProposalsCount, duplicatesCount, communityReviewCount] =
    await Promise.all([
      getReviewQueueApps(),
      getAllAppsForAdmin(),
      getPendingSuggestionsCount(),
      getTicketsNeedingReplyCount(),
      getAllProfiles(),
      getBanAppeals(),
      getSiteReviews({ includeHidden: true }),
      getForumModerationFeed(),
      getPendingVersionProposalsCount(),
      getPendingDuplicateReportsCount(),
      getPendingCommunityReviewCount()
    ]);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-black">פאנל פיקוח</h1>
          <p className="text-gray-400">בדיקת אפליקציות ותוכנות, הצעות אפליקציות ופניות תמיכה</p>
        </div>
        {/* משהו חריג / לא עובד / בעיה שאין לצוות יכולת לטפל בה - SMS מיידי למנהל */}
        <StaffAlertButton senderName={profile.username} senderRole={profile.role === "admin" ? "מנהל" : "צוות פיקוח"} />
      </div>
      <ModeratorDashboardClient
        apps={apps}
        versionProposalsCount={versionProposalsCount}
        duplicatesCount={duplicatesCount}
        communityReviewCount={communityReviewCount}
        allApps={allApps}
        suggestionsPendingCount={suggestionsPendingCount}
        ticketsNeedingReplyCount={ticketsNeedingReplyCount}
        profiles={profiles}
        currentProfile={profile}
        banAppeals={banAppeals}
        siteReviews={siteReviews.reviews}
        forumPosts={forumPosts}
      />
    </div>
  );
}
