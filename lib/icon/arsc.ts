// קריאת טבלת המשאבים של APK (resources.arsc): ממזהה משאב לכל הגרסאות שלו (צפיפות מסך, שפה...).
// מפוענח רק מה שמבקשים, כי באפליקציות גדולות הטבלה מכילה מאות אלפי ערכים.
import { stringPool, TYPE_STRING, type ResValue } from "./axml";

export interface ResConfig {
  locale: string;
  density: number;
  sdk: number;
  night: boolean;
  mcc: number;
}

export interface ResEntry {
  config: ResConfig;
  value: ResValue;
}

interface TypeChunk {
  offset: number;
  config: ResConfig;
}

export class ResourceTable {
  private globalStrings: (i: number) => string = () => "";
  private types = new Map<number, TypeChunk[]>(); // המפתח: (חבילה << 8) | סוג

  constructor(private buf: Buffer) {
    if (buf.length < 12 || buf.readUInt16LE(0) !== 0x0002) throw new Error("טבלת המשאבים אינה תקינה");
    let p = buf.readUInt16LE(2);
    while (p + 8 <= buf.length) {
      const type = buf.readUInt16LE(p);
      const size = buf.readUInt32LE(p + 4);
      if (size < 8 || p + size > buf.length) break;
      if (type === 0x0001) this.globalStrings = stringPool(buf, p);
      else if (type === 0x0200) this.readPackage(p, size);
      p += size;
    }
  }

  private readPackage(start: number, size: number) {
    const buf = this.buf;
    const packageId = buf.readUInt32LE(start + 8);
    let p = start + buf.readUInt16LE(start + 2);
    while (p + 8 <= start + size) {
      const type = buf.readUInt16LE(p);
      const chunkSize = buf.readUInt32LE(p + 4);
      if (chunkSize < 8 || p + chunkSize > start + size) break;
      if (type === 0x0201 && chunkSize >= 24) {
        const key = (packageId << 8) | buf[p + 8];
        let list = this.types.get(key);
        if (!list) this.types.set(key, (list = []));
        list.push({ offset: p, config: this.readConfig(p + 20) });
      }
      p += chunkSize;
    }
  }

  private readConfig(p: number): ResConfig {
    const buf = this.buf;
    const size = Math.min(buf.readUInt32LE(p), buf.length - p);
    const byte = (at: number) => (at < size ? buf[p + at] : 0);
    const short = (at: number) => byte(at) | (byte(at + 1) << 8);
    const lang = byte(8) ? (byte(8) & 0x80 ? "xx" : String.fromCharCode(byte(8), byte(9))) : "";
    return {
      mcc: short(4),
      locale: lang,
      density: short(14),
      sdk: short(24),
      night: (byte(29) & 0x30) === 0x20
    };
  }

  lookup(id: number): ResEntry[] {
    const buf = this.buf;
    const chunks = this.types.get(id >>> 16);
    if (!chunks) return [];
    const index = id & 0xffff;
    const results: ResEntry[] = [];
    for (const chunk of chunks) {
      try {
        const p = chunk.offset;
        const headerSize = buf.readUInt16LE(p + 2);
        const flags = buf[p + 9];
        const count = buf.readUInt32LE(p + 12);
        const entriesStart = buf.readUInt32LE(p + 16);
        const table = p + headerSize;
        let offset = -1;
        if (flags & 0x01) {
          // טבלה דלילה: זוגות (אינדקס, היסט/4) ממוינים
          let lo = 0;
          let hi = count - 1;
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const found = buf.readUInt16LE(table + mid * 4);
            if (found === index) {
              offset = buf.readUInt16LE(table + mid * 4 + 2) * 4;
              break;
            }
            if (found < index) lo = mid + 1;
            else hi = mid - 1;
          }
        } else if (index < count) {
          if (flags & 0x02) {
            const o = buf.readUInt16LE(table + index * 2);
            if (o !== 0xffff) offset = o * 4;
          } else {
            const o = buf.readUInt32LE(table + index * 4);
            if (o !== 0xffffffff) offset = o;
          }
        }
        if (offset < 0) continue;

        const e = p + entriesStart + offset;
        const entryFlags = buf.readUInt16LE(e + 2);
        let value: ResValue;
        if (entryFlags & 0x0008) {
          // רשומה דחוסה (אנדרואיד 14): סוג הערך בבית העליון של הדגלים
          value = { type: entryFlags >> 8, data: buf.readUInt32LE(e + 4) };
        } else {
          if (entryFlags & 0x0001) continue; // ערך מורכב (סגנון/מערך) - לא רלוונטי
          const v = e + buf.readUInt16LE(e);
          value = { type: buf[v + 3], data: buf.readUInt32LE(v + 4) };
        }
        if (value.type === TYPE_STRING) value.str = this.globalStrings(value.data);
        results.push({ config: chunk.config, value });
      } catch {
        // רשומה פגומה - מדלגים
      }
    }
    return results;
  }
}
