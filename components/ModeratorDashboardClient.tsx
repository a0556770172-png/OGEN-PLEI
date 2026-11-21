"use client";
import { useEffect, useState } from "react";
import { ArrowLeftRight, ClipboardList, MessageCircle, Gift, BellRing, Tag, Users, LayoutGrid, Siren, Flag, HardDrive, MessageSquareWarning, ScrollText, History, Star, Lightbulb, Archive, BarChart3, Copy, HandHelping, Images } from "lucide-react";
import ReviewQueue from "./ReviewQueue";
import VersionProposalsQueue from "./VersionProposalsQueue";
import DuplicatesQueue from "./DuplicatesQueue";
import CommunityReviewQueue from "./CommunityReviewQueue";
import TicketsPanel from "./TicketsPanel";
import SuggestionsQueue from "./SuggestionsQueue";
import NotificationsPanel from "./NotificationsPanel";
import CategoriesManager from "./CategoriesManager";
import UserManagementTable from "./UserManagementTable";
import IconBackfillPanel from "./IconBackfillPanel";
import CouncilPanel from "./CouncilPanel";
import AppReportsQueue from "./AppReportsQueue";
import SizeOverridePanel from "./SizeOverridePanel";
import BanAppealsPanel from "./BanAppealsPanel";
import SiteRulesEditorPanel from "./SiteRulesEditorPanel";
import AuditLogPanel from "./AuditLogPanel";
import SiteReviewsPanel from "./SiteReviewsPanel";
import ForumModerationPanel from "./ForumModerationPanel";
import StatsPanel from "./StatsPanel";
import AppOwnershipPanel from "./AppOwnershipPanel";
import ImagesManagerPanel from "./ImagesManagerPanel";
import type { SiteReviewRow } from "@/lib/siteReviews";
import type { ForumPost } from "@/lib/forum";
import type { AppRow, Profile, BanAppeal } from "@/types/database";

type TabKey = "notifications" | "review" | "duplicates" | "community" | "allApps" | "ownership" | "tickets" | "ticketsArchive" | "suggestions" | "categories" | "users" | "council" | "reports" | "sizeOverrides" | "banAppeals" | "teamTracking" | "siteRules" | "siteReviews" | "forum" | "stats" | "images";

export default function ModeratorDashboardClient({
  apps,
  versionProposalsCount = 0,
  duplicatesCount = 0,
  communityReviewCount = 0,
  allApps,
  suggestionsPendingCount,
  ticketsNeedingReplyCount,
  profiles,
  currentProfile,
  banAppeals,
  siteReviews,
  forumPosts
}: {
  apps: AppRow[];
  versionProposalsCount?: number;
  duplicatesCount?: number;
  communityReviewCount?: number;
  allApps: AppRow[];
  suggestionsPendingCount: number;
  ticketsNeedingReplyCount: number;
  profiles: Profile[];
  currentProfile: Profile;
  banAppeals: BanAppeal[];
  siteReviews: SiteReviewRow[];
  forumPosts: ForumPost[];
}) {
  const [tab, setTab] = useState<TabKey>("notifications");

  // תמיכה בקישור ישיר לטאב מסוים (למשל ?tab=tickets) - ראו הסבר זהה ב-AdminDashboardClient.tsx.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const wanted = params.get("tab") as TabKey | null;
    if (wanted && ["tickets", "council", "review", "duplicates", "community"].includes(wanted)) setTab(wanted);
  }, []);

  const pendingBanAppealsCount = banAppeals.filter((a) => a.status === "pending").length;
  const notificationCount = apps.length + versionProposalsCount + duplicatesCount + communityReviewCount + suggestionsPendingCount + ticketsNeedingReplyCount + pendingBanAppealsCount;

  const tabs = [
    { key: "notifications", label: `התראות${notificationCount ? ` (${notificationCount})` : ""}`, icon: BellRing },
    { key: "stats", label: "סטטיסטיקה", icon: BarChart3 },
    { key: "review", label: `בדיקת פרסום (${apps.length + versionProposalsCount})`, icon: ClipboardList },
    { key: "allApps", label: `כל האפליקציות (${allApps.length})`, icon: LayoutGrid },
    { key: "ownership", label: "ציבורי ופרטי", icon: ArrowLeftRight },
    { key: "images", label: "תמונות", icon: Images },
    { key: "suggestions", label: "הצעות אפליקציות", icon: Gift },
    { key: "tickets", label: "הודעות", icon: MessageCircle },
    { key: "ticketsArchive", label: "ארכיון שיחות", icon: Archive },
    { key: "categories", label: "קטגוריות", icon: Tag },
    { key: "users", label: "ניהול משתמשים", icon: Users },
    { key: "council", label: "ועדה", icon: Siren },
    { key: "reports", label: "דיווחים על אפליקציות", icon: Flag },
    { key: "duplicates", label: `כפילויות${duplicatesCount ? ` (${duplicatesCount})` : ""}`, icon: Copy },
    { key: "community", label: `בקשות קהילה${communityReviewCount ? ` (${communityReviewCount})` : ""}`, icon: HandHelping },
    { key: "sizeOverrides", label: "הרשאות גודל", icon: HardDrive },
    { key: "banAppeals", label: `ערעורי חסימה${pendingBanAppealsCount ? ` (${pendingBanAppealsCount})` : ""}`, icon: MessageSquareWarning },
    { key: "teamTracking", label: "מעקב צוותים", icon: History },
    { key: "siteReviews", label: "תגובות על האתר", icon: Star },
    { key: "forum", label: "פורום", icon: Lightbulb },
    { key: "siteRules", label: "חוקי האתר", icon: ScrollText }
  ] as const;

  const notificationItems = [
    { key: "review", label: "אפליקציות ממתינות לבדיקה", description: "אפליקציות חדשות וגרסאות חדשות שממתינות לאישור/דחייה שלך", count: apps.length + versionProposalsCount, icon: ClipboardList },
    { key: "community", label: "בקשות קהילה לאישור", description: "בקשות שסומנו \"בוצעה\" - אישור נותן למתנדב את המוניטין", count: communityReviewCount, icon: HandHelping },
    { key: "duplicates", label: "דיווחי כפילות", description: "משתמשים שדיווחו שאפליקציה מופיעה פעמיים / עושה את אותה פעולה", count: duplicatesCount, icon: Copy },
    { key: "suggestions", label: "הצעות אפליקציות ממתינות", description: "משתמשים שהציעו אפליקציה להוספה למאגר הציבורי", count: suggestionsPendingCount, icon: Gift },
    { key: "tickets", label: "הודעות ממתינות למענה", description: "הודעות שמשתמשים כתבו ועדיין לא קיבלו תגובה", count: ticketsNeedingReplyCount, icon: MessageCircle },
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
      {tab === "stats" && <StatsPanel />}
      {/* צוות פיקוח יכול גם למחוק אפליקציות, לא רק לאשר/לדחות */}
      {tab === "review" && (
        <div className="flex flex-col gap-6">
          <VersionProposalsQueue />
          <ReviewQueue apps={apps} canDelete={true} />
        </div>
      )}
      {tab === "ownership" && <AppOwnershipPanel />}
      {tab === "images" && <ImagesManagerPanel apps={allApps} />}
      {tab === "allApps" && (
        <div className="flex flex-col gap-4">
          <IconBackfillPanel />
          {/* גם כפילויות של אפליקציות שכבר אושרו - לפי שיקול דעת הצוות */}
          <ReviewQueue apps={allApps} canDelete={true} emptyMessage="אין אפליקציות באתר עדיין." />
        </div>
      )}
      {tab === "suggestions" && <SuggestionsQueue />}
      {tab === "tickets" && <TicketsPanel currentProfile={currentProfile} profiles={profiles} />}
      {tab === "ticketsArchive" && <TicketsPanel currentProfile={currentProfile} profiles={profiles} archived />}
      {tab === "categories" && <CategoriesManager />}
      {tab === "users" && <UserManagementTable profiles={profiles} />}
      {tab === "council" && <CouncilPanel currentProfile={currentProfile} />}
      {tab === "duplicates" && <DuplicatesQueue />}
      {tab === "community" && <CommunityReviewQueue />}
      {tab === "reports" && <AppReportsQueue />}
      {tab === "sizeOverrides" && <SizeOverridePanel profiles={profiles} isAdmin={false} selfId={currentProfile.id} />}
      {tab === "banAppeals" && <BanAppealsPanel appeals={banAppeals} />}
      {/* "מעקב צוותים" - אותו לוג בדיוק כמו "מעקב פיקוח" של הניהול, אבל ללא כפתור ביטול
          פעולה: כל חבר צוות רואה מה כל אחד עשה, ורק מנהל בפועל יכול לבטל פעולות. */}
      {tab === "teamTracking" && <AuditLogPanel readOnly={true} />}
      {/* שליטה בתגובות/ביקורות על האתר - הסתרה, הצגה ומחיקה. אותו פאנל של הניהול;
          ה-API כבר מתיר לכל חבר צוות (isStaff), וכל פעולה נרשמת ב"מעקב צוותים". */}
      {tab === "siteReviews" && <SiteReviewsPanel reviews={siteReviews} />}
      {/* גישה מלאה לפורום: כל הפוסטים והתגובות (כולל מוסתרים), הסתרה/מחיקה, וחסימת
          משתמשים מכתיבה. אותן פעולות זמינות גם ישירות מעמוד הפורום (תפריט ⋯). */}
      {tab === "forum" && <ForumModerationPanel posts={forumPosts} />}
      {tab === "siteRules" && <SiteRulesEditorPanel isAdmin={false} />}
    </div>
  );
}
