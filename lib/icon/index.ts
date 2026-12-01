// נקודת הכניסה: מזהה את סוג הקובץ לפי התוכן שלו (לא לפי הסיומת) ומחלץ אייקון.
import { extractFromApk, extractFromBundle, type AppIconInfo } from "./apk";
import { extractFromMsi } from "./msi";
import { extractFromPe } from "./pe";
import { finalizePng, isRasterImage, MAX_IMAGE_BYTES } from "./image";
import type { ByteSource } from "./source";
import { Zip, type ZipEntry } from "./zip";

export type { AppIconInfo } from "./apk";
export { httpSource, bufferSource, type ByteSource } from "./source";

export type FileIconResult = AppIconInfo & { unsupported?: boolean };

const MAX_NESTED_BYTES = 300 * 1024 * 1024;

// metadataOnly: רק שם חבילה/גרסה, בלי לצייר אייקון (רלוונטי לאנדרואיד בלבד)
export async function extractFileIcon(source: ByteSource, metadataOnly = false): Promise<FileIconResult> {
  if (source.size < 64) return { unsupported: true };
  const magic = await source.read(0, 8);

  if (magic.toString("ascii", 0, 2) === "MZ") {
    if (metadataOnly) return {};
    return { png: (await extractFromPe(source)) ?? undefined };
  }
  if (magic.readUInt32BE(0) === 0xd0cf11e0 && magic.readUInt32BE(4) === 0xa1b11ae1) {
    if (metadataOnly) return {};
    const msi = await extractFromMsi(source);
    return { ...msi, png: msi.png ?? undefined };
  }
  if (magic.toString("ascii", 0, 2) === "PK") return extractFromZip(await Zip.open(source), metadataOnly, 0);
  return { unsupported: true };
}

async function extractFromZip(zip: Zip, metadataOnly: boolean, depth: number): Promise<FileIconResult> {
  if (zip.get("AndroidManifest.xml")) return extractFromApk(zip, [], metadataOnly);
  if (zip.get("AppxManifest.xml")) return metadataOnly ? {} : { png: await extractFromAppx(zip) };
  const lower = (e: ZipEntry) => e.name.toLowerCase();
  if (zip.entries.some((e) => lower(e).endsWith(".apk"))) return extractFromBundle(zip, metadataOnly);
  if (depth > 0) return { unsupported: true };

  // חבילת ווינדוס (msixbundle / appxbundle)
  const packages = zip.entries.filter((e) => /\.(msix|appx)$/.test(lower(e)));
  if (packages.length) {
    if (metadataOnly) return {};
    const main = packages.sort((a, b) => b.size - a.size)[0];
    return extractFromZip(await Zip.open(await zip.open(main, MAX_NESTED_BYTES)), metadataOnly, depth + 1);
  }

  // תוכנה שנארזה ב-ZIP: מחפשים את קובץ ההפעלה/ההתקנה הראשי
  if (metadataOnly) return {};
  const penalty = (e: ZipEntry) =>
    /(unins|uninstall|vcredist|vc_redist|dotnet|crashpad|crash|helper|updater|elevate|python)/.test(lower(e)) ? 1 : 0;
  const folders = (e: ZipEntry) => e.name.split("/").length;
  const programs = zip.entries
    .filter((e) => /\.(exe|msi)$/.test(lower(e)) && !lower(e).startsWith("__macosx/"))
    .sort((a, b) => penalty(a) - penalty(b) || folders(a) - folders(b) || b.size - a.size);
  for (const program of programs.slice(0, 4)) {
    try {
      const inner = await extractFileIcon(await zip.open(program, MAX_NESTED_BYTES));
      if (inner.png) return inner;
    } catch {
      // מנסים את הקובץ הבא
    }
  }
  return programs.length ? {} : { unsupported: true };
}

// MSIX / APPX: הלוגו רשום ב-AppxManifest.xml, והקבצים עצמם נושאים סיומות גודל (logo.scale-200.png)
async function extractFromAppx(zip: Zip): Promise<Buffer | undefined> {
  const xml = (await zip.read(zip.get("AppxManifest.xml")!, 4 * 1024 * 1024)).toString("utf8");
  const declared = [
    /Square150x150Logo\s*=\s*"([^"]+)"/.exec(xml)?.[1],
    /Square44x44Logo\s*=\s*"([^"]+)"/.exec(xml)?.[1],
    /<Logo>\s*([^<]+?)\s*<\/Logo>/.exec(xml)?.[1]
  ];
  const found: ZipEntry[] = [];
  for (const logo of declared) {
    if (!logo) continue;
    const path = logo.replace(/\\/g, "/").toLowerCase();
    const dot = path.lastIndexOf(".");
    const stem = dot > 0 ? path.slice(0, dot) : path;
    found.push(
      ...zip.entries.filter((e) => {
        const name = e.name.toLowerCase();
        return (name === path || name.startsWith(`${stem}.`)) && /\.(png|jpg|jpeg)$/.test(name) && !name.includes("contrast-");
      })
    );
    if (found.length) break; // הלוגו הראשון ברשימה שנמצא - הוא המועדף
  }
  for (const entry of found.sort((a, b) => b.size - a.size)) {
    const buf = await zip.read(entry, MAX_IMAGE_BYTES);
    if (isRasterImage(buf)) return finalizePng(buf);
  }
  return undefined;
}
