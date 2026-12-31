"use client";
import { useEffect, useState } from "react";
import { ArrowLeftRight, ClipboardList, Users, Crown, MessageCircle, Gift, Tag, LayoutGrid, BellRing, Settings, ShieldAlert, ShieldCheck, Siren, History, Flag, HardDrive, MessageSquareWarning, ScrollText, Share2, Archive, Bot, Star, Lightbulb, KeyRound, BarChart3, Megaphone, Copy, HandHelping, Images, MessagesSquare, UserPlus, Smartphone, Wallet, Briefcase } from "lucide-react";
import RevenuePanel from "./RevenuePanel";
import BusinessAdminPanel from "./BusinessAdminPanel";
import StaffAlertsAdminPanel from "./StaffAlertsAdminPanel";
import SecurityCenterPanel from "./SecurityCenterPanel";
import ReviewQueue from "./ReviewQueue";
import VersionProposalsQueue from "./VersionProposalsQueue";
import DuplicatesQueue from "./DuplicatesQueue";
import CommunityReviewQueue from "./CommunityReviewQueue";
import UserManagementTable from "./UserManagementTable";
import ProRequestsQueue from "./ProRequestsQueue";
import TicketsPanel from "./TicketsPanel";
import SuggestionsQueue from "./SuggestionsQueue";
import CategoriesManager from "./CategoriesManager";
import NotificationsPanel from "./NotificationsPanel";
import SiteSettingsPanel from "./SiteSettingsPanel";
import MigrationEmailPanel from "./MigrationEmailPanel";
import EmailNotificationsPanel from "./EmailNotificationsPanel";
import IconBackfillPanel from "./IconBackfillPanel";
import DeletionRequestsPanel from "./DeletionRequestsPanel";
import CouncilPanel from "./CouncilPanel";
import AuditLogPanel from "./AuditLogPanel";
import AppReportsQueue from "./AppReportsQueue";
import SizeOverridePanel from "./SizeOverridePanel";
import BanAppealsPanel from "./BanAppealsPanel";
import SiteRulesEditorPanel from "./SiteRulesEditorPanel";
import ReferralsPanel from "./ReferralsPanel";
import BotConfigPanel from "./BotConfigPanel";
import SiteReviewsPanel from "./SiteReviewsPanel";
import ForumModerationPanel from "./ForumModerationPanel";
import PasswordResetsPanel from "./PasswordResetsPanel";
import StatsPanel from "./StatsPanel";
import AdManagementPanel from "./AdManagementPanel";
import AppOwnershipPanel from "./AppOwnershipPanel";
import ImagesManagerPanel from "./ImagesManagerPanel";
import ChatMonitorPanel from "./ChatMonitorPanel";
import TeamApplicationsPanel from "./TeamApplicationsPanel";
import InstallsPanel from "./InstallsPanel";
import type { ForumPost } from "@/lib/forum";
import type { AppRow, Profile, ProRequest, UserDeletionRequest, BanAppeal, ReferralEvent } from "@/types/database";
import type { SiteReviewRow } from "@/lib/siteReviews";

type TabKey = "business" | "notifications" | "staffAlerts" | "revenue" | "review" | "duplicates" | "community" | "allApps" | "ownership" | "archive" | "users" | "pro" | "tickets" | "ticketsArchive" | "suggestions" | "categories" | "deletionRequests" | "council" | "auditLog" | "reports" | "sizeOverrides" | "banAppeals" | "referrals" | "siteReviews" | "forum" | "passwordResets" | "bot" | "siteRules" | "settings" | "stats" | "ads" | "images" | "chatMonitor" | "teamApps" | "security" | "installs";

export default function AdminDashboardClient({
  apps,
  versionProposalsCount = 0,
  duplicatesCount = 0,
  communityReviewCount = 0,
  allApps,
  profiles,
  proRequests,
  suggestionsPendingCount,
  ticketsNeedingReplyCount,
  deletionRequests,
  councilAutoApprovedCount,
  requireEmailVerification,
  forumButtonVisible,
  businessTrackReleased,
  currentProfile,
  banAppeals,
  referralEvents,
  siteReviews,
  forumPosts
}: {
  apps: AppRow[];
  versionProposalsCount?: number;
  duplicatesCount?: number;
  communityReviewCount?: number;
  allApps: AppRow[];
  profiles: Profile[];
  proRequests: ProRequest[];
  suggestionsPendingCount: number;
  ticketsNeedingReplyCount: number;
  deletionRequests: UserDeletionRequest[];
  councilAutoApprovedCount: number;
  requireEmailVerification: boolean;
  forumButtonVisible: boolean;
  businessTrackReleased: boolean;
  currentProfile: Profile;
  banAppeals: BanAppeal[];
  referralEvents: ReferralEvent[];
  siteReviews: SiteReviewRow[];
  forumPosts: ForumPost[];
}) {
  const [tab, setTab] = useState<TabKey>("notifications");

  // תמיכה בקישור ישיר לטאב מסוים (למשל ?tab=tickets) - משמש את פעמון ההתראות בניווט
  // (components/NotificationBell.tsx) כדי לפתוח ישר את הטאב הרלוונטי, במקום שהמנהל/פיקוח
  // יצטרך לחפש אותו ידנית אחרי שהוא לוחץ על התראה.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const wanted = params.get("tab") as TabKey | null;
    if (wanted && ["tickets", "council", "review", "duplicates", "community", "teamApps", "staffAlerts", "business"].includes(wanted)) setTab(wanted);
  }, []);

  const pendingBanAppealsCount = banAppeals.filter((a) => a.status === "pending").length;
  // ארכיון (פיצ'ר 6): כל האפליקציות שהוסרו מהתצוגה הציבורית (status = archived), בלשונית נפרדת.
  const archivedApps = allApps.filter((a) => a.status === "archived");
  const activeApps = allApps.filter((a) => a.status !== "archived");

  const notificationCount =
    apps.length + versionProposalsCount + duplicatesCount + communityReviewCount + proRequests.length + suggestionsPendingCount + ticketsNeedingReplyCount + deletionRequests.length + councilAutoApprovedCount + pendingBanAppealsCount;

  const tabs = [
    { key: "notifications", label: `התראות${notificationCount ? ` (${notificationCount})` : ""}`, icon: BellRing },
    { key: "staffAlerts", label: "התראות מהצוות", icon: Siren },
    { key: "stats", label: "סטטיסטיקה", icon: BarChart3 },
    { key: "business", label: "מסלול עסקי", icon: Briefcase },
    { key: "revenue", label: "הכנסות", icon: Wallet },
    { key: "installs", label: "התקנות", icon: Smartphone },
    { key: "security", label: "מרכז אבטחה", icon: ShieldCheck },
    { key: "ads", label: "פרסומות", icon: Megaphone },
    { key: "review", label: `בדיקת פרסום (${apps.length + versionProposalsCount})`, icon: ClipboardList },
    { key: "allApps", label: `כל האפליקציות (${activeApps.length})`, icon: LayoutGrid },
    { key: "ownership", label: "ציבורי ופרטי", icon: ArrowLeftRight },
    { key: "images", label: "תמונות", icon: Images },
    { key: "archive", label: `ארכיון (${archivedApps.length})`, icon: Archive },
    { key: "pro", label: `בקשות PRO (${proRequests.length})`, icon: Crown },
    { key: "suggestions", label: "הצעות אפליקציות", icon: Gift },
    { key: "tickets", label: "הודעות", icon: MessageCircle },
    { key: "ticketsArchive", label: "ארכיון שיחות", icon: Archive },
    { key: "categories", label: "קטגוריות", icon: Tag },
    { key: "users", label: "ניהול משתמשים", icon: Users },
    { key: "teamApps", label: "מועמדויות לצוות", icon: UserPlus },
    { key: "deletionRequests", label: `בקשות מחיקת משתמשים (${deletionRequests.length})`, icon: ShieldAlert },
    { key: "passwordResets", label: "איפוסי סיסמה", icon: KeyRound },
    { key: "council", label: "ועדה", icon: Siren },
    { key: "chatMonitor", label: "ניהול צאטים", icon: MessagesSquare },
    { key: "auditLog", label: "מעקב פיקוח", icon: History },
    { key: "reports", label: "דיווחים על אפליקציות", icon: Flag },
    { key: "duplicates", label: `כפילויות${duplicatesCount ? ` (${duplicatesCount})` : ""}`, icon: Copy },
    { key: "community", label: `בקשות קהילה${communityReviewCount ? ` (${communityReviewCount})` : ""}`, icon: HandHelping },
    { key: "sizeOverrides", label: "הרשאות גודל", icon: HardDrive },
    { key: "banAppeals", label: `ערעורי חסימה${pendingBanAppealsCount ? ` (${pendingBanAppealsCount})` : ""}`, icon: MessageSquareWarning },
    { key: "referrals", label: "הפניות", icon: Share2 },
    { key: "siteReviews", label: "ביקורות על האתר", icon: Star },
    { key: "forum", label: "פורום", icon: Lightbulb },
    { key: "bot", label: "צ'אט-בוט", icon: Bot },
    { key: "siteRules", label: "חוקי האתר", icon: ScrollText },
    { key: "settings", label: "הגדרות", icon: Settings }
  ] as const;

  const notificationItems = [
    { key: "review", label: "אפליקציות ממתינות לבדיקה", description: "אפליקציות חדשות וגרסאות חדשות שממתינות לאישור/דחייה שלך", count: apps.length + versionProposalsCount, icon: ClipboardList },
    { key: "community", label: "בקשות קהילה לאישור", description: "בקשות שסומנו \"בוצעה\" - אישור נותן למתנדב את המוניטין", count: communityReviewCount, icon: HandHelping },
    { key: "duplicates", label: "דיווחי כפילות", description: "משתמשים שדיווחו שאפליקציה מופיעה פעמיים / עושה את אותה פעולה", count: duplicatesCount, icon: Copy },
    { key: "pro", label: "בקשות PRO ממתינות", description: "מפתחים שביקשו שדרוג לחשבון PRO", count: proRequests.length, icon: Crown },
    { key: "suggestions", label: "הצעות אפליקציות ממתינות", description: "משתמשים שהציעו אפליקציה להוספה למאגר הציבורי", count: suggestionsPendingCount, icon: Gift },
    { key: "tickets", label: "הודעות ממתינות למענה", description: "הודעות שמשתמשים כתבו ועדיין לא קיבלו תגובה", count: ticketsNeedingReplyCount, icon: MessageCircle },
    { key: "deletionRequests", label: "בקשות מחיקת משתמשים מצוות פיקוח", description: "בקשות מחיקה שהגיש צוות הפיקוח וממתינות לאישורך", count: deletionRequests.length, icon: ShieldAlert },
    { key: "council", label: "ועדות שנפתחו אוטומטית ע\"י הצוות", description: "שני חברי צוות ביקשו לפתוח ועדה תוך 24 שעות - דורש תשומת לבך", count: councilAutoApprovedCount, icon: Siren },
    { key: "banAppeals", label: "ערעורי חסימה ממתינים", description: "משתמשים חסומים שכתבו ערעור וממתינים לתגובת צוות", count: pendingBanAppealsCount, icon: MessageSquareWarning }
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
              tab === t.key ? "bg-primary text-[#fff] shadow-glow" : "bg-surface2 text-gray-400 hover:text-white"
            }`}
          >
            <t.icon className="h-4 w-4" /> {t.label}
          </button>
        ))}
      </div>

      {tab === "notifications" && <NotificationsPanel items={notificationItems} onNavigate={(key) => setTab(key as TabKey)} />}
      {tab === "staffAlerts" && <StaffAlertsAdminPanel />}
      {tab === "stats" && <StatsPanel />}
      {tab === "business" && <BusinessAdminPanel released={businessTrackReleased} />}
      {tab === "revenue" && <RevenuePanel />}
      {tab === "installs" && <InstallsPanel />}
      {tab === "security" && <SecurityCenterPanel />}
      {tab === "ads" && <AdManagementPanel />}
      {tab === "review" && (
        <div className="flex flex-col gap-6">
          <VersionProposalsQueue />
          <ReviewQueue apps={apps} canDelete={true} />
        </div>
      )}
      {tab === "ownership" && <AppOwnershipPanel />}
      {tab === "images" && <ImagesManagerPanel apps={allApps} />}
      {tab === "chatMonitor" && <ChatMonitorPanel />}
      {tab === "teamApps" && <TeamApplicationsPanel />}
      {tab === "allApps" && (
        <div className="flex flex-col gap-4">
          <IconBackfillPanel />
          <ReviewQueue apps={activeApps} canDelete={true} isAdmin={true} emptyMessage="אין אפליקציות באתר עדיין." />
        </div>
      )}
      {tab === "archive" && (
        <ReviewQueue apps={archivedApps} canDelete={true} isAdmin={true} emptyMessage="אין אפליקציות בארכיון. אפליקציות שתעביר ל'בנתיים' יופיעו כאן." />
      )}
      {tab === "pro" && <ProRequestsQueue requests={proRequests} />}
      {tab === "suggestions" && <SuggestionsQueue />}
      {tab === "tickets" && <TicketsPanel currentProfile={currentProfile} profiles={profiles} />}
      {tab === "ticketsArchive" && <TicketsPanel currentProfile={currentProfile} profiles={profiles} archived />}
      {tab === "categories" && <CategoriesManager />}
      {tab === "users" && <UserManagementTable profiles={profiles} isAdmin={true} />}
      {tab === "deletionRequests" && <DeletionRequestsPanel requests={deletionRequests} />}
      {tab === "passwordResets" && <PasswordResetsPanel />}
      {tab === "council" && <CouncilPanel currentProfile={currentProfile} />}
      {tab === "auditLog" && <AuditLogPanel />}
      {tab === "duplicates" && <DuplicatesQueue />}
      {tab === "community" && <CommunityReviewQueue />}
      {tab === "reports" && <AppReportsQueue />}
      {tab === "sizeOverrides" && <SizeOverridePanel profiles={profiles} isAdmin={true} selfId={currentProfile.id} />}
      {tab === "banAppeals" && <BanAppealsPanel appeals={banAppeals} />}
      {tab === "referrals" && <ReferralsPanel events={referralEvents} />}
      {tab === "siteReviews" && <SiteReviewsPanel reviews={siteReviews} />}
      {tab === "forum" && <ForumModerationPanel posts={forumPosts} />}
      {tab === "bot" && <BotConfigPanel />}
      {tab === "siteRules" && <SiteRulesEditorPanel isAdmin={true} />}
      {tab === "settings" && (
        <>
          <SiteSettingsPanel requireEmailVerification={requireEmailVerification} forumButtonVisible={forumButtonVisible} businessTrackReleased={businessTrackReleased} />
          <EmailNotificationsPanel />
          <MigrationEmailPanel />
        </>
      )}
    </div>
  );
}
