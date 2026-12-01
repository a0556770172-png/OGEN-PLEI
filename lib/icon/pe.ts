// ווינדוס: חילוץ האייקון מקובץ EXE / DLL (טבלת המשאבים של PE) ומקובצי ICO.
import sharp from "sharp";
import { finalizePng, isRasterImage, MAX_IMAGE_BYTES } from "./image";
import type { ByteSource } from "./source";

interface IconImage {
  width: number;
  height: number;
  bits: number;
  load(): Promise<Buffer>;
}

const RT_ICON = 3;
const RT_GROUP_ICON = 14;
const MAX_DIR_ENTRIES = 4096;

// התמונה הגדולה והעשירה ביותר בצבעים קודמת
function byQuality(a: IconImage, b: IconImage) {
  return b.width * b.height - a.width * a.height || b.bits - a.bits;
}

// תמונה בתוך אייקון: PNG, או DIB (כותרת BITMAPINFOHEADER, פיקסלים ואז מסכת שקיפות)
async function iconImageToPng(data: Buffer): Promise<Buffer | null> {
  if (isRasterImage(data)) return finalizePng(data);
  if (data.length < 40) return null;
  const headerSize = data.readUInt32LE(0);
  const width = data.readInt32LE(4);
  const height = Math.floor(Math.abs(data.readInt32LE(8)) / 2);
  const bits = data.readUInt16LE(14);
  const compression = data.readUInt32LE(16);
  if (headerSize < 40 || width <= 0 || width > 1024 || height <= 0 || height > 1024) return null;
  if (![1, 4, 8, 16, 24, 32].includes(bits) || (compression !== 0 && compression !== 3)) return null;

  const paletteCount = bits <= 8 ? Math.min(data.readUInt32LE(32) || 1 << bits, 256) : 0;
  const paletteStart = headerSize + (compression === 3 && headerSize === 40 ? 12 : 0);
  const pixelStart = paletteStart + paletteCount * 4;
  const stride = (((width * bits + 31) >> 5) << 2) >>> 0;
  const maskStride = ((width + 31) >> 5) << 2;
  const maskStart = pixelStart + stride * height;
  if (maskStart > data.length) return null;
  const hasMask = maskStart + maskStride * height <= data.length;

  const out = Buffer.alloc(width * height * 4);
  let anyAlpha = false;
  for (let y = 0; y < height; y++) {
    const row = pixelStart + (height - 1 - y) * stride;
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      let r: number, g: number, b: number, a = 255;
      if (bits === 32) {
        b = data[row + x * 4]; g = data[row + x * 4 + 1]; r = data[row + x * 4 + 2]; a = data[row + x * 4 + 3];
        if (a) anyAlpha = true;
      } else if (bits === 24) {
        b = data[row + x * 3]; g = data[row + x * 3 + 1]; r = data[row + x * 3 + 2];
      } else if (bits === 16) {
        const v = data.readUInt16LE(row + x * 2);
        r = (((v >> 10) & 31) * 255) / 31; g = (((v >> 5) & 31) * 255) / 31; b = ((v & 31) * 255) / 31;
      } else {
        const perByte = 8 / bits;
        const byte = data[row + Math.floor(x / perByte)];
        const index = (byte >> (8 - bits * ((x % perByte) + 1))) & ((1 << bits) - 1);
        const c = paletteStart + Math.min(index, paletteCount - 1) * 4;
        b = data[c]; g = data[c + 1]; r = data[c + 2];
      }
      out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = a;
    }
  }
  // בלי ערוץ שקיפות אמיתי - השקיפות נקבעת לפי המסכה
  if (bits !== 32 || !anyAlpha) {
    for (let y = 0; y < height; y++) {
      const row = maskStart + (height - 1 - y) * maskStride;
      for (let x = 0; x < width; x++) {
        const transparent = hasMask && (data[row + (x >> 3)] & (0x80 >> (x & 7))) !== 0;
        out[(y * width + x) * 4 + 3] = transparent ? 0 : 255;
      }
    }
  }
  return sharp(out, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

async function bestImage(images: IconImage[]): Promise<Buffer | null> {
  for (const image of images.sort(byQuality).slice(0, 8)) {
    try {
      const png = await iconImageToPng(await image.load());
      if (png) return png;
    } catch {
      // תמונה פגומה - מנסים את הבאה בגודלה
    }
  }
  return null;
}

export async function extractFromIco(source: ByteSource): Promise<Buffer | null> {
  const header = await source.read(0, 6);
  if (header.readUInt16LE(0) !== 0 || header.readUInt16LE(2) !== 1) return null;
  const count = Math.min(header.readUInt16LE(4), 256);
  const dir = await source.read(6, count * 16);
  const images: IconImage[] = [];
  for (let i = 0; i < count; i++) {
    const e = i * 16;
    const length = dir.readUInt32LE(e + 8);
    const offset = dir.readUInt32LE(e + 12);
    if (!length || length > MAX_IMAGE_BYTES || offset + length > source.size) continue;
    images.push({
      width: dir[e] || 256,
      height: dir[e + 1] || 256,
      bits: dir.readUInt16LE(e + 6),
      load: () => source.read(offset, length)
    });
  }
  return bestImage(images);
}

export async function extractFromPe(source: ByteSource): Promise<Buffer | null> {
  const dos = await source.read(0, 64);
  if (dos.toString("ascii", 0, 2) !== "MZ") return null;
  const peOffset = dos.readUInt32LE(60);
  const coff = await source.read(peOffset, 24);
  if (coff.readUInt32LE(0) !== 0x00004550) return null; // קובץ DOS/NE ישן
  const sectionCount = Math.min(coff.readUInt16LE(6), 96);
  const optionalSize = coff.readUInt16LE(20);
  const optional = await source.read(peOffset + 24, optionalSize);
  const pe32plus = optional.readUInt16LE(0) === 0x20b;
  const dirStart = pe32plus ? 112 : 96;
  if (optionalSize < dirStart + 24) return null;
  const resourceRva = optional.readUInt32LE(dirStart + 2 * 8);
  if (!resourceRva) return null;

  const sectionTable = await source.read(peOffset + 24 + optionalSize, sectionCount * 40);
  const sections = Array.from({ length: sectionCount }, (_, i) => ({
    virtualSize: sectionTable.readUInt32LE(i * 40 + 8),
    va: sectionTable.readUInt32LE(i * 40 + 12),
    rawSize: sectionTable.readUInt32LE(i * 40 + 16),
    rawOffset: sectionTable.readUInt32LE(i * 40 + 20)
  }));
  const toOffset = (rva: number): number => {
    const s = sections.find((x) => rva >= x.va && rva < x.va + Math.max(x.virtualSize, x.rawSize));
    if (!s) throw new Error("כתובת משאב מחוץ לקובץ");
    return rva - s.va + s.rawOffset;
  };
  const base = toOffset(resourceRva);

  async function directory(relative: number) {
    const head = await source.read(base + relative, 16);
    const count = Math.min(head.readUInt16LE(12) + head.readUInt16LE(14), MAX_DIR_ENTRIES);
    const body = await source.read(base + relative + 16, count * 8);
    return Array.from({ length: count }, (_, i) => {
      const id = body.readUInt32LE(i * 8);
      const target = body.readUInt32LE(i * 8 + 4);
      return { id, isDirectory: target >= 0x80000000, offset: target & 0x7fffffff };
    });
  }

  // יורדים עד לנתון עצמו (רמת השפה: לוקחים את הראשונה)
  async function leaf(entry: { isDirectory: boolean; offset: number }): Promise<() => Promise<Buffer>> {
    let current = entry;
    for (let depth = 0; current.isDirectory && depth < 3; depth++) {
      const next = (await directory(current.offset))[0];
      if (!next) throw new Error("תיקיית משאבים ריקה");
      current = next;
    }
    const data = await source.read(base + current.offset, 16);
    const offset = toOffset(data.readUInt32LE(0));
    const length = data.readUInt32LE(4);
    if (length > MAX_IMAGE_BYTES) throw new Error("משאב גדול מדי");
    return () => source.read(offset, length);
  }

  const types = await directory(0);
  const groupType = types.find((t) => t.id === RT_GROUP_ICON);
  const iconType = types.find((t) => t.id === RT_ICON);
  if (!groupType || !iconType) return null;
  const icons = await directory(iconType.offset);

  // ווינדוס מציג את קבוצת האייקונים הראשונה בקובץ; אם היא פגומה - ממשיכים לבאה
  for (const group of (await directory(groupType.offset)).slice(0, 4)) {
    try {
      const data = await (await leaf(group))();
      const count = Math.min(data.readUInt16LE(4), Math.floor((data.length - 6) / 14));
      const images: IconImage[] = [];
      for (let i = 0; i < count; i++) {
        const e = 6 + i * 14;
        const id = data.readUInt16LE(e + 12);
        const icon = icons.find((x) => x.id === id);
        if (!icon) continue;
        images.push({
          width: data[e] || 256,
          height: data[e + 1] || 256,
          bits: data.readUInt16LE(e + 6),
          load: async () => (await leaf(icon))()
        });
      }
      const png = await bestImage(images);
      if (png) return png;
    } catch {
      // ממשיכים לקבוצה הבאה
    }
  }
  return null;
}
