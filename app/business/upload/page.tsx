import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import AppUploadForm from "@/components/AppUploadForm";
import { getCurrentProfile } from "@/lib/profile";
import { planFor, bigUploadAvailable, PRO_MAX } from "@/lib/constants";
import { businessTrackReleased, isBusinessTrackVisible } from "@/lib/businessTrack";
import { isActiveBusiness } from "@/lib/business/account";
import { getBusinessSettings } from "@/lib/business/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "העלאת אפליקציה בתשלום", robots: { index: false } };

export default async function BusinessUploadPage() {
  const { profile } = await getCurrentProfile();
  if (!isBusinessTrackVisible(profile, await businessTrackReleased())) notFound();
  if (!profile || !(await isActiveBusiness(profile))) redirect("/business");

  const plan = planFor(profile);
  const s = await getBusinessSettings();
  return (
    <Suspense fallback={null}>
      <AppUploadForm
        maxScreenshots={plan.maxScreenshots}
        maxFileMb={plan.maxFileMb}
        bigUploadMb={bigUploadAvailable(profile) ? PRO_MAX.bigUploadMb : null}
        paidFee={{ percent: s.feePercent, fixedCents: s.feeFixedCents }}
      />
    </Suspense>
  );
}
