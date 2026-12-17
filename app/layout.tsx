import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Heebo } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar";
import BotWidget from "@/components/BotWidget";
import AnimatedBackground from "@/components/AnimatedBackground";
import ModeratorAgreementGate from "@/components/ModeratorAgreementGate";
import SiteRulesGate from "@/components/SiteRulesGate";
import SiteVisitTracker from "@/components/SiteVisitTracker";
import BanWatcher from "@/components/BanWatcher";
import ReferralCapture from "@/components/ReferralCapture";
import FeatureAnnounce from "@/components/FeatureAnnounce";
import VideoAnnounce from "@/components/VideoAnnounce";
import NewNotificationsPeek from "@/components/NewNotificationsPeek";
import SiteTranslator from "@/components/SiteTranslator";
import StaffRecruitBadge from "@/components/StaffRecruitBadge";
import PromoFloatingBadge from "@/components/PromoFloatingBadge";
import NavigationProgress from "@/components/NavigationProgress";
import MotionProvider from "@/components/MotionProvider";

const heebo = Heebo({ subsets: ["hebrew", "latin"], weight: ["300","400","500","700","900"], variable: "--font-heebo" });

// כתובת האתר בפרודקשן - יש להגדיר את NEXT_PUBLIC_SITE_URL במשתני הסביבה ב-Vercel
// (Settings -> Environment Variables) לכתובת האמיתית (למשל https://ogen-plei-qype.vercel.app
// או דומיין מותאם אישית אם יש), אחרת הקישורים בתגי ה-SEO יצביעו בטעות ל-localhost.
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://ogen-plei-qype.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "עוגן פליי — מאגר וחנות אפליקציות ותוכנות",
    template: "%s | עוגן פליי"
  },
  description:
    "עוגן פליי - מאגר וחנות אפליקציות ותוכנות מחשב מאובטחת ומוקפדת לציבור החרדי. כל אפליקציה ותוכנה עוברת בדיקה ידנית לפני פרסום. הורידו, פרסמו, וגלו אפליקציות ותוכנות איכותיות בחינם.",
  keywords: [
    "עוגן פליי",
    "עוגן",
    "מאגר אפליקציות",
    "חנות אפליקציות",
    "אפליקציות לחרדים",
    "תוכנות לחרדים",
    "הורדת אפליקציות",
    "אפליקציות מאובטחות",
    "Ogen Play"
  ],
  applicationName: "עוגן פליי",
  authors: [{ name: "עוגן פליי" }],
  generator: "Next.js",
  verification: {
    // אימות בעלות באתר לגוגל סרץ' קונסול - בנוסף לקובץ ה-HTML שהועלה ל-public/,
    // מתג meta זה משמש כשיטת אימות גיבוי חלופית (google-site-verification).
    google: "0ac1856404bd19a0",
    // אימות האתר מול רשת הפרסום Monetag (תג meta בשם "monetag").
    other: { monetag: "3d54f09064fb681f217b836ec7c373b1" }
  },
  openGraph: {
    type: "website",
    locale: "he_IL",
    siteName: "עוגן פליי",
    title: "עוגן פליי — מאגר וחנות אפליקציות ותוכנות",
    description:
      "מאגר וחנות אפליקציות ותוכנות מחשב מאובטחת ומוקפדת לציבור החרדי. כל אפליקציה עוברת בדיקה ידנית לפני פרסום.",
    url: SITE_URL,
    images: [{ url: "/logo-512.png", width: 512, height: 512, alt: "עוגן פליי" }]
  },
  twitter: {
    card: "summary",
    title: "עוגן פליי — מאגר וחנות אפליקציות ותוכנות",
    description: "מאגר וחנות אפליקציות ותוכנות מחשב מאובטחת ומוקפדת לציבור החרדי.",
    images: ["/logo-512.png"]
  },
  alternates: {
    canonical: SITE_URL
  }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // נתונים מובנים (JSON-LD) כדי שגוגל יבין שמדובר באתר/מאגר אפליקציות בשם "עוגן פליי",
  // ויוכל להציג תוצאת חיפוש עשירה יותר (Sitelinks Search Box וכו') כשמחפשים את שם האתר.
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        name: "עוגן פליי",
        alternateName: ["Ogen Play", "עוגן", "מאגר אפליקציות עוגן פליי"],
        url: SITE_URL,
        potentialAction: {
          "@type": "SearchAction",
          target: `${SITE_URL}/?q={search_term_string}`,
          "query-input": "required name=search_term_string"
        }
      },
      {
        "@type": "Organization",
        name: "עוגן פליי",
        url: SITE_URL,
        logo: `${SITE_URL}/logo-512.png`
      }
    ]
  };

  return (
    <html lang="he" dir="rtl" className="dark" suppressHydrationWarning>
      <head>
        {/* סקריפט חוסם קטן: קורא את בחירת המצב הכהה/בהיר שנשמרה מביקור קודם ומחיל אותה
            *לפני* הרינדור הראשון של הדף, כדי למנוע הבהוב של מצב שגוי (FOUC) ברגע הטעינה.
            אותו דבר לשפה: במצב אנגלית קובע כיוון LTR ומסתיר את הדף עד שהתרגום מוחל (עם גיבוי של 3 שניות). */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem('ogen-theme')==='light'){document.documentElement.classList.add('light')}var a=localStorage.getItem('ogen-accent');if(a&&a!=='purple'){document.documentElement.setAttribute('data-accent',a)}}catch(e){}try{var l=null;try{l=localStorage.getItem('ogen-lang')}catch(e){}if(!l){var m=document.cookie.match(/(?:^|; )ogen-lang=([^;]*)/);l=m&&m[1]}if(l==='en'){var d=document.documentElement;d.lang='en';d.dir='ltr';d.classList.add('i18n-pending');if(document.cookie.indexOf('ogen-lang=en')<0){document.cookie='ogen-lang=en; path=/; max-age=31536000; samesite=lax'}setTimeout(function(){d.classList.remove('i18n-pending')},3000)}}catch(e){}`
          }}
        />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        {/* אימות בעלות/הפעלת Google AdSense - הסקריפט חייב להיות ב-head בעמוד השרת (SSR),
            כדי שסורק גוגל יוכל לוודא בעלות על האתר. */}
        <script
          async
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4033864146844193"
          crossOrigin="anonymous"
        />
      </head>
      <body className={`${heebo.variable} font-sans bg-bg text-gray-100 min-h-screen antialiased relative`}>
        <MotionProvider>
        {/* useSearchParams בתוך הרכיב דורש גבול Suspense (אחרת עמודים סטטיים נכשלים בבנייה) */}
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        <SiteTranslator />
        <AnimatedBackground />
        <SiteVisitTracker />
        <BanWatcher />
        <ReferralCapture />
        <FeatureAnnounce />
        <VideoAnnounce />
        <NewNotificationsPeek />
        <SiteRulesGate />
        <ModeratorAgreementGate />
        <Navbar />
        <BotWidget />
        {/* באנרים צפים בפינה הימנית-תחתונה - בעמודה אחת כדי שלא יעלו זה על זה */}
        <div className="fixed bottom-6 right-6 z-40 flex flex-col items-end gap-2">
          <PromoFloatingBadge />
          <StaffRecruitBadge />
        </div>
        <main className="relative z-10 mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:px-8">{children}</main>
        <footer className="relative z-10 border-t border-border/60 py-8 text-center text-sm text-gray-500">
          <nav className="mb-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <Link href="/about" className="hover:text-gray-300 hover:underline">הסברים</Link>
            <Link href="/site-rules" className="hover:text-gray-300 hover:underline">חוקי האתר</Link>
            <Link href="/terms" className="hover:text-gray-300 hover:underline">תנאי שימוש</Link>
            <Link href="/privacy" className="hover:text-gray-300 hover:underline">מדיניות פרטיות</Link>
            <Link href="/advertise" className="hover:text-gray-300 hover:underline">פרסום באתר</Link>
            <Link href="/support" className="hover:text-gray-300 hover:underline">צור קשר</Link>
          </nav>
          כל הזכויות שמורות © עוגן פליי {new Date().getFullYear()}
        </footer>
        </MotionProvider>
      </body>
    </html>
  );
}
