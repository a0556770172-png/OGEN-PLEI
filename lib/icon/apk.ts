// אנדרואיד: APK יחיד, או חבילה (apks / xapk / apkm) שמכילה כמה קבצי APK.
import { isReference, parseBinaryXml, TYPE_STRING, type ResValue, type XmlNode } from "./axml";
import { ResourceTable } from "./arsc";
import { newContext, renderValue, resolve, resolveString, type ApkPart } from "./drawable";
import { ICON_SIZE, isBlank, isRasterImage, finalizePng, MAX_IMAGE_BYTES } from "./image";
import { Zip, type ZipEntry } from "./zip";

export interface AppIconInfo {
  png?: Buffer;
  packageName?: string;
  appName?: string;
  versionName?: string;
}

const MAX_MANIFEST_BYTES = 20 * 1024 * 1024;
const MAX_TABLE_BYTES = 150 * 1024 * 1024;
const MAX_NESTED_APK_BYTES = 600 * 1024 * 1024;

async function openPart(zip: Zip): Promise<ApkPart> {
  const entry = zip.get("resources.arsc");
  let table: ResourceTable | null = null;
  if (entry) {
    try {
      table = new ResourceTable(await zip.read(entry, MAX_TABLE_BYTES));
    } catch {
      table = null;
    }
  }
  return { zip, table };
}

// מקורות האייקון לפי מה שהמשתמש רואה במכשיר: פעילות המשגר, האפליקציה, ואז האייקון העגול
function iconValues(manifest: XmlNode): ResValue[] {
  const application = manifest.children.find((c) => c.name === "application");
  if (!application) return [];
  const isLauncher = (activity: XmlNode) =>
    activity.children.some(
      (filter) =>
        filter.name === "intent-filter" &&
        filter.children.some((c) => c.name === "category" && /LAUNCHER$/.test(c.attrs.get("name")?.str ?? ""))
    );
  // רכיב כבוי (enabled="false") הוא בדרך כלל אייקון חלופי שהמשתמש יכול לבחור - לא מה שמוצג
  const launchers = application.children.filter(
    (c) => (c.name === "activity" || c.name === "activity-alias") && c.attrs.get("enabled")?.data !== 0 && isLauncher(c)
  );
  const values = [
    ...launchers.slice(0, 3).map((a) => a.attrs.get("icon")),
    application.attrs.get("icon"),
    application.attrs.get("roundIcon"),
    ...launchers.slice(0, 3).map((a) => a.attrs.get("roundIcon"))
  ];
  const seen = new Set<number>();
  return values.filter((v): v is ResValue => {
    if (!v || !(isReference(v) || v.type === TYPE_STRING) || seen.has(v.data)) return false;
    seen.add(v.data);
    return true;
  });
}

async function renderIcon(parts: ApkPart[], values: ResValue[]): Promise<Buffer | undefined> {
  for (const value of values) {
    const candidates = isReference(value)
      ? resolve(parts, value.data)
      : [{ value, part: parts[0] }];
    for (const c of candidates.slice(0, 12)) {
      try {
        // תמונה מוכנה: שומרים על הגודל המקורי. כל השאר (XML / צבע) - מציירים ב-512
        if (c.value.type === TYPE_STRING && c.value.str) {
          let entry: ZipEntry | undefined;
          let zip: Zip | undefined;
          for (const p of [c.part, ...parts]) {
            entry = p.zip.get(c.value.str);
            if (entry) { zip = p.zip; break; }
          }
          if (!entry || !zip) continue;
          const buf = await zip.read(entry, MAX_IMAGE_BYTES);
          if (isRasterImage(buf)) {
            const png = await finalizePng(buf);
            if (!(await isBlank(png))) return png;
            continue;
          }
        }
        const png = await renderValue(newContext(parts), c.value, c.part, { size: ICON_SIZE, dp: 48 });
        if (png && !(await isBlank(png))) return png;
      } catch {
        // אפשרות שלא הצליחה להצטייר - ממשיכים לבאה
      }
    }
  }
  return undefined;
}

// zips[0] הוא ה-APK הראשי; השאר splits שמכילים משאבים נוספים (בעיקר לפי צפיפות מסך)
export async function extractFromApk(base: Zip, splits: Zip[], metadataOnly: boolean): Promise<AppIconInfo> {
  const manifestEntry = base.get("AndroidManifest.xml");
  if (!manifestEntry) throw new Error("AndroidManifest.xml לא נמצא בקובץ");
  const manifest = parseBinaryXml(await base.read(manifestEntry, MAX_MANIFEST_BYTES));
  const parts = [await openPart(base)];

  const application = manifest.children.find((c) => c.name === "application");
  const info: AppIconInfo = {
    packageName: manifest.attrs.get("package")?.str || undefined,
    appName: resolveString(parts, application?.attrs.get("label")),
    versionName: resolveString(parts, manifest.attrs.get("versionName"))
  };
  if (metadataOnly) return info;

  for (const split of splits) parts.push(await openPart(split));
  info.png = await renderIcon(parts, iconValues(manifest));
  return info;
}

// חבילה: מוצאים את ה-APK הראשי (זה שיש לו אפליקציה) ואת ה-splits של המשאבים
export async function extractFromBundle(bundle: Zip, metadataOnly: boolean): Promise<AppIconInfo> {
  const apks = bundle.entries.filter((e) => e.name.toLowerCase().endsWith(".apk"));
  if (!apks.length) throw new Error("לא נמצא קובץ APK בתוך החבילה");
  const fileName = (e: ZipEntry) => e.name.slice(e.name.lastIndexOf("/") + 1).toLowerCase();
  const isSplit = (e: ZipEntry) => /^(split_)?config[._]|^split_config|^config\./.test(fileName(e));
  const rank = (e: ZipEntry) => (fileName(e) === "base.apk" ? 3 : fileName(e).startsWith("base-master") ? 2 : isSplit(e) ? 0 : 1);
  const main = [...apks].sort((a, b) => rank(b) - rank(a) || b.size - a.size)[0];
  const base = await Zip.open(await bundle.open(main, MAX_NESTED_APK_BYTES));

  const splits: Zip[] = [];
  if (!metadataOnly) {
    const densitySplits = apks
      .filter((e) => e !== main && /dpi|base-/i.test(fileName(e)))
      .sort((a, b) => (/xxxhdpi/i.test(fileName(b)) ? 1 : 0) - (/xxxhdpi/i.test(fileName(a)) ? 1 : 0))
      .slice(0, 6);
    for (const e of densitySplits) {
      try {
        splits.push(await Zip.open(await bundle.open(e, 100 * 1024 * 1024)));
      } catch {
        // split פגום - ממשיכים בלעדיו
      }
    }
  }

  let info: AppIconInfo = {};
  let failure: unknown;
  try {
    info = await extractFromApk(base, splits, metadataOnly);
  } catch (err) {
    failure = err;
  }
  // XAPK / APKM כוללים גם אייקון מוכן בשורש החבילה
  if (!metadataOnly && !info.png) {
    const ready = bundle.get("icon.png");
    if (ready) {
      const buf = await bundle.read(ready, MAX_IMAGE_BYTES);
      if (isRasterImage(buf)) info.png = await finalizePng(buf);
    }
  }
  if (failure && !info.png) throw failure;
  return info;
}
