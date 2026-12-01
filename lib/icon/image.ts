// עזרי תמונה. תמונות שמגיעות מתוך קבצים שהועלו נבדקות לפי התוכן שלהן - לעולם לא מעבירים
// ל-sharp קובץ SVG (או כל פורמט אחר) שהגיע מבחוץ.
import sharp from "sharp";

export const ICON_SIZE = 512;
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_PIXELS = 4096 * 4096;

export function isRasterImage(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  if (buf.readUInt32BE(0) === 0x89504e47) return true; // PNG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true; // JPEG
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return true;
  return buf.toString("ascii", 0, 4) === "GIF8";
}

export function openRaster(buf: Buffer) {
  if (!isRasterImage(buf)) throw new Error("פורמט תמונה לא נתמך");
  return sharp(buf, { limitInputPixels: MAX_PIXELS });
}

// אייקון סופי: PNG מרובע-לכל-היותר 512, בלי הגדלה של אייקונים קטנים.
export async function finalizePng(buf: Buffer): Promise<Buffer> {
  return openRaster(buf)
    .resize(ICON_SIZE, ICON_SIZE, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
}

// תמונה שקופה לגמרי = החילוץ בעצם נכשל. (stats בודק את התמונה כפי שנטענה, ולכן ערוץ
// השקיפות הוא האחרון - ויש כזה רק כשהתמונה אינה אטומה)
export async function isBlank(png: Buffer): Promise<boolean> {
  const stats = await openRaster(png).stats();
  return !stats.isOpaque && stats.channels[stats.channels.length - 1].max < 16;
}
