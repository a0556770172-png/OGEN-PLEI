"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { m as motion } from "framer-motion";
import { Save, UploadCloud, Loader2, AlertCircle, CheckCircle2, Image as ImageIcon, FileArchive, ShieldCheck, LogOut } from "lucide-react";
import RichTextEditor from "@/components/RichTextEditor";
import StatusBadge from "@/components/StatusBadge";
import { PAYMENTS, planFor } from "@/lib/constants";
import { putToR2 } from "@/lib/uploadHelpers";
import type { AppRow, Category } from "@/types/database";
import FileKindNotice from "./FileKindNotice";
import ScreenshotsEditor from "./ScreenshotsEditor";

export default function EditAppForm({
  app,
  ownerPlan,
  bigUploadMb = null,
  categories,
  isStaffUser = false,
  leavePartnerOf = null
}: {
  app: AppRow;
  // המסלול של בעל האפליקציה (או של העורך כשהוא בעלים/שותף).
  ownerPlan: { is_pro?: boolean | null; is_pro_max?: boolean | null };
  // ההעלאה החודשית הגדולה של PRO MAX, כשהיא זמינה.
  bigUploadMb?: number | null;
  categories: Category[];
  // צוות (מנהל/פיקוח) - רואה כלים נוספים: אופליין/אונליין ו"מותאם נטפרי".
  isStaffUser?: boolean;
  // אם המשתמש הוא השותף באפליקציה שיתופית - שם הבעלים (מוצג בכפתור "עזיבת שותפות").
  leavePartnerOf?: string | null;
}) {
  const router = useRouter();

  // --- עריכת פרטי פרסום ---
  const [name, setName] = useState(app.name);
  const [shortDescription, setShortDescription] = useState(app.short_description);
  const [descriptionHtml, setDescriptionHtml] = useState(app.description_html);
  // "מותאם נטפרי" הוא קטגוריה ייעודית שמחליפה את הרגילה - לצוות מוצג כתיבת סימון נפרד, ואת
  // הקטגוריה הרגילה בוחרים מהרשימה (בלי "מותאם נטפרי" בתוכה).
  const [netfree, setNetfree] = useState(app.category === "netfree");
  const [category, setCategory] = useState(app.category === "netfree" ? "general" : app.category);
  const [offlineSupport, setOfflineSupport] = useState<"offline" | "online" | "unknown">(app.offline_support ?? "unknown");
  const [icon, setIcon] = useState<File | null>(null);
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsMsg, setDetailsMsg] = useState("");
  const [detailsErr, setDetailsErr] = useState("");

  async function saveDetails(e: React.FormEvent) {
    e.preventDefault();
    setSavingDetails(true);
    setDetailsErr("");
    setDetailsMsg("");
    try {
      const res = await fetch(`/api/apps/${app.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          shortDescription,
          descriptionHtml,
          // לצוות: הקטגוריה נקבעת לפי סימון הנטפרי; לבעלים - כמו שהיה (הרשימה כוללת הכל)
          category: isStaffUser ? (netfree ? "netfree" : category) : category,
          ...(isStaffUser ? { offlineSupport } : {}),
          iconFileName: icon?.name,
          iconContentType: icon?.type
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "שגיאה בשמירה");

      if (icon && json.iconUploadUrl) {
        await putToR2(json.iconUploadUrl, icon);
      }

      setDetailsMsg(json.backToReview ? "הפרטים נשמרו, והאפליקציה חזרה לבדיקה." : "הפרטים נשמרו בהצלחה!");
      router.refresh();
    } catch (err: any) {
      setDetailsErr(err.message || "שגיאה כללית");
    } finally {
      setSavingDetails(false);
    }
  }

  // --- העלאת גרסה חדשה ---
  const [versionFile, setVersionFile] = useState<File | null>(null);
  const [versionNumber, setVersionNumber] = useState(app.version);
  const [versionStatus, setVersionStatus] = useState<"idle" | "uploading" | "done">("idle");
  const [versionErr, setVersionErr] = useState("");
  const [versionZipTarget, setVersionZipTarget] = useState<"apk" | "software">("apk");
  const [versionPendingReview, setVersionPendingReview] = useState(false);

  async function uploadNewVersion(e: React.FormEvent) {
    e.preventDefault();
    if (!versionFile) return;
    setVersionStatus("uploading");
    setVersionErr("");
    try {
      const initRes = await fetch(`/api/apps/${app.id}/version-upload-init`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: versionFile.name,
          fileSize: versionFile.size,
          contentType: versionFile.type || "application/octet-stream"
        })
      });
      const initJson = await initRes.json();
      if (!initRes.ok) throw new Error(initJson.error || "שגיאה באתחול ההעלאה");

      await putToR2(initJson.uploadUrl, versionFile);

      const finalizeRes = await fetch(`/api/apps/${app.id}/version-finalize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileKey: initJson.fileKey,
          fileName: versionFile.name,
          fileSize: versionFile.size,
          version: versionNumber,
          zipTarget: versionZipTarget
        })
      });
      const finalizeJson = await finalizeRes.json();
      if (!finalizeRes.ok) throw new Error(finalizeJson.error || "שגיאה בשמירת הגרסה");

      setVersionPendingReview(!!finalizeJson.pendingProposal);
      setVersionStatus("done");
      setVersionFile(null);
      router.refresh();
    } catch (err: any) {
      setVersionStatus("idle");
      setVersionErr(err.message || "שגיאה כללית");
    }
  }

  const plan = planFor(ownerPlan);

  // --- עזיבת שותפות (רק לשותף באפליקציה שיתופית) ---
  const [leaving, setLeaving] = useState(false);
  async function leavePartnership() {
    if (!window.confirm("לעזוב את השותפות? האפליקציה תישאר אצל הבעלים, והמוניטין החדש שלה יעבור אליו. המוניטין שכבר נצבר נשאר שלך.")) return;
    setLeaving(true);
    const res = await fetch(`/api/apps/${app.id}/partner`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    setLeaving(false);
    if (!res.ok) {
      setDetailsErr(json.error || "שגיאה בעזיבת השותפות");
      return;
    }
    router.push("/profile");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <div className="mb-1 flex items-center gap-2">
          <h1 className="text-2xl font-black">עריכת {app.name}</h1>
          <StatusBadge status={app.status} />
        </div>
        <p className="text-sm text-gray-400">כאן אפשר לעדכן את פרטי הפרסום, או להעלות גרסה חדשה.</p>
        {leavePartnerOf && (
          <button
            type="button"
            onClick={leavePartnership}
            disabled={leaving}
            className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-red-400 hover:bg-red-500/10"
          >
            {leaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LogOut className="h-3.5 w-3.5" />}
            עזיבת השותפות עם {leavePartnerOf}
          </button>
        )}
      </div>

      <motion.form
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        onSubmit={saveDetails}
        className="card flex flex-col gap-4 p-6"
      >
        <h2 className="font-bold text-white">פרטי הפרסום</h2>
        {app.price_cents != null && !isStaffUser && (
          <p className="rounded-xl border border-gold/40 bg-gold/10 p-3 text-sm text-gold">שינוי בשם, בתיאור, באייקון, בתמונות או בסרטון מחזיר את האפליקציה לבדיקה. עד האישור היא לא למכירה, ומי שכבר קנה ממשיך להשתמש.</p>
        )}

        {detailsErr && (
          <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            <AlertCircle className="h-4 w-4 shrink-0" /> {detailsErr}
          </div>
        )}
        {detailsMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm text-accent">
            <CheckCircle2 className="h-4 w-4 shrink-0" /> {detailsMsg}
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-sm text-gray-400">שם האפליקציה / התוכנה</label>
          <input required value={name} onChange={(e) => setName(e.target.value)} className="input-field" />
        </div>
        <div>
          <label className="mb-1.5 block text-sm text-gray-400">תיאור קצר (יוצג בכרטיס)</label>
          <input required maxLength={140} value={shortDescription} onChange={(e) => setShortDescription(e.target.value)} className="input-field" />
        </div>
        <div>
          <label className="mb-1.5 block text-sm text-gray-400">תיאור מלא</label>
          <RichTextEditor value={descriptionHtml} onChange={setDescriptionHtml} placeholder="תארו את האפליקציה..." />
        </div>
        <div>
          <label className="mb-1.5 block text-sm text-gray-400">קטגוריה</label>
          <select
            value={isStaffUser && netfree ? "netfree" : category}
            onChange={(e) => setCategory(e.target.value)}
            disabled={isStaffUser && netfree}
            className="input-field disabled:opacity-50"
          >
            {(isStaffUser && netfree ? categories : isStaffUser ? categories.filter((c) => c.value !== "netfree") : categories).map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </div>

        {isStaffUser && (
          <div className="flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
            <p className="flex items-center gap-1.5 text-sm font-bold text-primary-light"><ShieldCheck className="h-4 w-4" /> כלי צוות</p>
            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-gray-300">
              <input type="checkbox" checked={netfree} onChange={(e) => setNetfree(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-primary" />
              <span>
                מותאם נטפרי
                <span className="mt-0.5 block text-xs text-gray-500">
                  מסמן שהאפליקציה עברה עריכה להמעטת פרסומות ומתאימה לנטפרי (הקטגוריה "מותאם נטפרי" מחליפה את הרגילה). כשמורידים את הסימון - הקטגוריה חוזרת לזו שנבחרה בתפריט למעלה.
                </span>
              </span>
            </label>
            <div>
              <p className="mb-1.5 text-sm text-gray-300">האם האפליקציה פועלת אופליין (בלי אינטרנט)?</p>
              <div className="flex flex-col gap-1.5 sm:flex-row sm:gap-4">
                {([
                  ["offline", "אופליין"],
                  ["online", "אונליין (חייבת אינטרנט)"],
                  ["unknown", "לא ידוע"]
                ] as const).map(([val, label]) => (
                  <label key={val} className="flex cursor-pointer items-center gap-2 text-sm text-gray-300">
                    <input type="radio" name="offlineSupport" checked={offlineSupport === val} onChange={() => setOfflineSupport(val)} className="h-4 w-4 shrink-0 accent-primary" />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}
        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-sm text-gray-400"><ImageIcon className="h-4 w-4" /> החלפת אייקון (אופציונלי)</label>
          <input type="file" accept="image/*" onChange={(e) => setIcon(e.target.files?.[0] ?? null)} className="input-field file:ms-3 file:rounded-lg file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-[#fff]" />
        </div>

        <button type="submit" disabled={savingDetails} className="btn-primary mt-2 w-full sm:w-auto">
          {savingDetails ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          שמירת שינויים
        </button>
      </motion.form>

      <ScreenshotsEditor
        appId={app.id}
        initialKeys={app.screenshot_keys ?? []}
        initialVideoKey={app.video_key ?? null}
        maxScreenshots={app.source === "public_suggestion" ? planFor(null).maxScreenshots : plan.maxScreenshots}
      />

      <motion.form
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        onSubmit={uploadNewVersion}
        className="card flex flex-col gap-4 p-6"
      >
        <div>
          <h2 className="font-bold text-white">העלאת גרסה חדשה</h2>
          <p className="text-xs text-gray-500">
            הגרסה החדשה תישלח לבדיקה ידנית של הצוות. עד האישור הגרסה הנוכחית ממשיכה להופיע בחנות ולהיות זמינה להורדה, ואחרי האישור היא נמחקת לגמרי כדי לחסוך מקום.
          </p>
        </div>

        {versionErr && (
          <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            <AlertCircle className="h-4 w-4 shrink-0" /> {versionErr}
          </div>
        )}
        {versionStatus === "done" && (
          <div className="flex items-center gap-2 rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm text-accent">
            <CheckCircle2 className="h-4 w-4 shrink-0" /> {versionPendingReview ? "הגרסה החדשה הועלתה וממתינה לבדיקה! עד האישור הגרסה הנוכחית נשארת בחנות." : "הגרסה החדשה הועלתה!"}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-sm text-gray-400">מספר גרסה</label>
            <input value={versionNumber} onChange={(e) => setVersionNumber(e.target.value)} className="input-field" placeholder="1.0.1" />
          </div>
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-sm text-gray-400"><FileArchive className="h-4 w-4" /> קובץ חדש (עד {app.price_cents != null ? `${PAYMENTS.maxFileMb / 1024}GB` : `${plan.maxFileMb}MB`})</label>
            <input type="file" onChange={(e) => setVersionFile(e.target.files?.[0] ?? null)} className="input-field file:ms-3 file:rounded-lg file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-[#fff]" />
            {app.price_cents == null && bigUploadMb && <p className="mt-1.5 text-xs text-purple-400">זמינה העלאה חודשית אחת של עד {bigUploadMb}MB (PRO MAX)</p>}
            <FileKindNotice file={versionFile} zipTarget={versionZipTarget} onZipTargetChange={setVersionZipTarget} />
          </div>
        </div>

        <button type="submit" disabled={!versionFile || versionStatus === "uploading"} className="btn-primary mt-2 w-full sm:w-auto">
          {versionStatus === "uploading" ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
          העלאת הגרסה החדשה
        </button>
      </motion.form>
    </div>
  );
}
