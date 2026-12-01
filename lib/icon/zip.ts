// קורא ZIP מינימלי מעל גישה אקראית: קורא רק את רשימת הקבצים ואת הקבצים שמבקשים.
// סלחני בדומה לאנדרואיד: אפליקציות "מעורפלות" משקרות לעיתים בשדות ההצפנה/הדחיסה.
import { inflateRawSync } from "zlib";
import { bufferSource, sliceSource, type ByteSource } from "./source";

export interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  size: number;
  localOffset: number;
}

const MAX_DIRECTORY_BYTES = 64 * 1024 * 1024;
const MAX_ENTRIES = 200_000;

export class Zip {
  private byName = new Map<string, ZipEntry>();

  private constructor(private source: ByteSource, readonly entries: ZipEntry[]) {
    for (const e of entries) if (!this.byName.has(e.name)) this.byName.set(e.name, e);
  }

  static async open(source: ByteSource): Promise<Zip> {
    const tailLength = Math.min(source.size, 65557 + 20);
    const tailStart = source.size - tailLength;
    const tail = await source.read(tailStart, tailLength);
    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error("הקובץ אינו ארכיון ZIP תקין");

    let count = tail.readUInt16LE(eocd + 10);
    let cdSize = tail.readUInt32LE(eocd + 12);
    let cdOffset = tail.readUInt32LE(eocd + 16);
    let cdEnd = tailStart + eocd;

    // ZIP64 (קבצים מעל 4GB או עם הרבה קבצים)
    if (eocd >= 20 && tail.readUInt32LE(eocd - 20) === 0x07064b50) {
      const eocd64Offset = Number(tail.readBigUInt64LE(eocd - 20 + 8));
      if (eocd64Offset + 56 <= source.size) {
        const rec = await source.read(eocd64Offset, 56);
        if (rec.readUInt32LE(0) === 0x06064b50) {
          count = Number(rec.readBigUInt64LE(32));
          cdSize = Number(rec.readBigUInt64LE(40));
          cdOffset = Number(rec.readBigUInt64LE(48));
          cdEnd = eocd64Offset;
        }
      }
    }
    if (cdSize > MAX_DIRECTORY_BYTES || cdSize > cdEnd) throw new Error("רשימת הקבצים בארכיון אינה תקינה");

    // ארכיון שמוצמד לסוף קובץ אחר (התקנה שמחלצת את עצמה) - ההיסטים מוזזים באותו גודל
    const shift = Math.max(0, cdEnd - cdSize - cdOffset);
    const cd = await source.read(cdOffset + shift, cdSize);

    const entries: ZipEntry[] = [];
    let p = 0;
    const limit = Math.min(MAX_ENTRIES, Math.max(count, 0) || MAX_ENTRIES);
    while (p + 46 <= cd.length && entries.length < limit && cd.readUInt32LE(p) === 0x02014b50) {
      const method = cd.readUInt16LE(p + 10);
      let compressedSize = cd.readUInt32LE(p + 20);
      let size = cd.readUInt32LE(p + 24);
      const nameLength = cd.readUInt16LE(p + 28);
      const extraLength = cd.readUInt16LE(p + 30);
      const commentLength = cd.readUInt16LE(p + 32);
      let localOffset = cd.readUInt32LE(p + 42);
      const name = cd.toString("utf8", p + 46, p + 46 + nameLength);

      let x = p + 46 + nameLength;
      const extraEnd = Math.min(cd.length, x + extraLength);
      while (x + 4 <= extraEnd) {
        const id = cd.readUInt16LE(x);
        const len = cd.readUInt16LE(x + 2);
        if (id === 0x0001) {
          let q = x + 4;
          const end = Math.min(extraEnd, q + len);
          const next = () => {
            const v = Number(cd.readBigUInt64LE(q));
            q += 8;
            return v;
          };
          if (size === 0xffffffff && q + 8 <= end) size = next();
          if (compressedSize === 0xffffffff && q + 8 <= end) compressedSize = next();
          if (localOffset === 0xffffffff && q + 8 <= end) localOffset = next();
        }
        x += 4 + len;
      }

      if (!name.endsWith("/")) entries.push({ name, method, compressedSize, size, localOffset: localOffset + shift });
      p += 46 + nameLength + extraLength + commentLength;
    }
    return new Zip(source, entries);
  }

  get(name: string): ZipEntry | undefined {
    return this.byName.get(name);
  }

  private async dataStart(entry: ZipEntry): Promise<number> {
    const header = await this.source.read(entry.localOffset, 30);
    if (header.readUInt32LE(0) !== 0x04034b50) throw new Error("כותרת קובץ פגומה בארכיון");
    return entry.localOffset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
  }

  async read(entry: ZipEntry, maxBytes: number): Promise<Buffer> {
    if (entry.size > maxBytes) throw new Error(`הקובץ ${entry.name} בארכיון גדול מדי`);
    const start = await this.dataStart(entry);
    if (entry.method === 8) {
      if (entry.compressedSize > maxBytes) throw new Error(`הקובץ ${entry.name} בארכיון גדול מדי`);
      const packed = await this.source.read(start, entry.compressedSize);
      // maxOutputLength מגן מפני "פצצת zip" שמצהירה על גודל קטן
      return inflateRawSync(packed, { maxOutputLength: Math.max(1, maxBytes) });
    }
    // כל שיטה אחרת נחשבת "ללא דחיסה" (כך אנדרואיד מתנהג)
    return this.source.read(start, entry.size);
  }

  // קובץ פנימי כמקור לגישה אקראית: אם נשמר בלי דחיסה - בלי להעתיק אותו כלל.
  async open(entry: ZipEntry, maxInflatedBytes: number): Promise<ByteSource> {
    if (entry.method === 8) return bufferSource(await this.read(entry, maxInflatedBytes));
    return sliceSource(this.source, await this.dataStart(entry), entry.size);
  }
}
