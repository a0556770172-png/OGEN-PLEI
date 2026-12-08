import { Suspense } from "react";
import AppUploadForm from "@/components/AppUploadForm";
import { getCurrentProfile } from "@/lib/profile";
import { planFor, bigUploadAvailable, PRO_MAX } from "@/lib/constants";
import { businessTrackReleased, isBusinessTrackVisible } from "@/lib/businessTrack";

// מונע רינדור סטטי בזמן ה-build (ראו הסבר מפורט ב-app/login/page.tsx)
export const dynamic = "force-dynamic";

// עוטפים ב-Suspense כי useSearchParams (מילוי מראש מהעוזר החכם - ?name=&cat=&...) דורש זאת.
export default async function UploadAppPage() {
  // מכסות המסלול של המעלה - לתצוגה ולהגבלת מספר צילומי המסך (השרת אוכף אותן שוב).
  const { profile } = await getCurrentProfile();
  const plan = planFor(profile);
  const bigUploadMb = profile && bigUploadAvailable(profile) ? PRO_MAX.bigUploadMb : null;
  // שדה מחיר: רק בחשבון עסקי, וכשהמסלול גלוי (למנהל, או לכולם אחרי שחרור).
  const canSetPrice = !!profile && !!profile.is_business && !!profile.is_pro_max && isBusinessTrackVisible(profile, await businessTrackReleased());
  return (
    <Suspense fallback={null}>
      <AppUploadForm maxScreenshots={plan.maxScreenshots} maxFileMb={plan.maxFileMb} bigUploadMb={bigUploadMb} canSetPrice={canSetPrice} />
    </Suspense>
  );
}
