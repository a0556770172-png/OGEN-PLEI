// קובץ התקנה MSI: מסד נתונים בתוך קובץ OLE מורכב. האייקון של התוכנה שמור בטבלת Icon,
// והשם שלו רשום במאפיין ARPPRODUCTICON.
import { extractFromIco, extractFromPe } from "./pe";
import { finalizePng, isRasterImage } from "./image";
import { bufferSource, type ByteSource } from "./source";

const END_OF_CHAIN = 0xfffffffa; // כל ערך מכאן ומעלה הוא סימון מיוחד
const MAX_FAT_SECTORS = 20_000;
const MAX_DIRECTORY_ENTRIES = 50_000;
const MAX_STREAM_BYTES = 64 * 1024 * 1024;

interface DirEntry {
  name: string;
  type: number;
  left: number;
  right: number;
  child: number;
  start: number;
  size: number;
}

class CompoundFile {
  private sectorSize = 512;
  private miniSize = 64;
  private miniCutoff = 4096;
  private fat: number[] = [];
  private miniFat: number[] = [];
  private miniStream: Buffer = Buffer.alloc(0);
  streams = new Map<string, DirEntry>();

  private constructor(private source: ByteSource) {}

  static async open(source: ByteSource): Promise<CompoundFile> {
    const file = new CompoundFile(source);
    await file.load();
    return file;
  }

  private async sector(index: number): Promise<Buffer> {
    return this.source.read((index + 1) * this.sectorSize, this.sectorSize);
  }

  private chain(start: number, table: number[], maxSectors: number): number[] {
    const out: number[] = [];
    for (let s = start; s < END_OF_CHAIN; s = table[s]) {
      if (s >= table.length || out.length >= maxSectors) throw new Error("שרשרת סקטורים פגומה בקובץ MSI");
      out.push(s);
    }
    return out;
  }

  private async readSectors(sectors: number[]): Promise<Buffer> {
    // מאחדים סקטורים רצופים לקריאה אחת
    const parts: Buffer[] = [];
    for (let i = 0; i < sectors.length; ) {
      let j = i + 1;
      while (j < sectors.length && sectors[j] === sectors[j - 1] + 1) j++;
      const offset = (sectors[i] + 1) * this.sectorSize;
      const length = Math.min((j - i) * this.sectorSize, this.source.size - offset);
      parts.push(await this.source.read(offset, length));
      i = j;
    }
    return Buffer.concat(parts);
  }

  private async load() {
    const header = await this.source.read(0, 512);
    const shift = header.readUInt16LE(30);
    if (shift !== 9 && shift !== 12) throw new Error("קובץ MSI לא תקין");
    this.sectorSize = 1 << shift;
    this.miniSize = 1 << header.readUInt16LE(32);
    const fatCount = Math.min(header.readUInt32LE(44), MAX_FAT_SECTORS, Math.ceil(this.source.size / this.sectorSize));
    const firstDir = header.readUInt32LE(48);
    this.miniCutoff = header.readUInt32LE(56);
    const firstMiniFat = header.readUInt32LE(60);

    const fatSectors: number[] = [];
    for (let i = 0; i < 109 && fatSectors.length < fatCount; i++) fatSectors.push(header.readUInt32LE(76 + i * 4));
    let difat = header.readUInt32LE(68);
    const perSector = this.sectorSize / 4;
    for (let guard = 0; difat < END_OF_CHAIN && fatSectors.length < fatCount && guard < 1000; guard++) {
      const s = await this.sector(difat);
      for (let i = 0; i < perSector - 1 && fatSectors.length < fatCount; i++) fatSectors.push(s.readUInt32LE(i * 4));
      difat = s.readUInt32LE((perSector - 1) * 4);
    }
    const fatData = await this.readSectors(fatSectors.filter((s) => s < END_OF_CHAIN));
    for (let i = 0; i + 4 <= fatData.length; i += 4) this.fat.push(fatData.readUInt32LE(i));

    const dirData = await this.readSectors(this.chain(firstDir, this.fat, MAX_DIRECTORY_ENTRIES / 4));
    const entries: DirEntry[] = [];
    for (let p = 0; p + 128 <= dirData.length; p += 128) {
      const nameLength = Math.max(0, Math.min(dirData.readUInt16LE(p + 64), 64) - 2);
      entries.push({
        name: decodeName(dirData.toString("utf16le", p, p + nameLength)),
        type: dirData[p + 66],
        left: dirData.readUInt32LE(p + 68),
        right: dirData.readUInt32LE(p + 72),
        child: dirData.readUInt32LE(p + 76),
        start: dirData.readUInt32LE(p + 116),
        size: dirData.readUInt32LE(p + 120)
      });
    }
    const root = entries[0];
    if (!root) throw new Error("קובץ MSI ריק");

    // רק הזרמים שבשורש (לא של תתי-אחסון כמו תרגומים)
    const stack = [root.child];
    const seen = new Set<number>();
    while (stack.length) {
      const i = stack.pop()!;
      if (i >= entries.length || seen.has(i)) continue;
      seen.add(i);
      const e = entries[i];
      if (e.type === 2) this.streams.set(e.name, e);
      stack.push(e.left, e.right);
    }

    if (firstMiniFat < END_OF_CHAIN) {
      const data = await this.readSectors(this.chain(firstMiniFat, this.fat, MAX_FAT_SECTORS));
      for (let i = 0; i + 4 <= data.length; i += 4) this.miniFat.push(data.readUInt32LE(i));
    }
    if (root.size && root.start < END_OF_CHAIN) {
      if (root.size > MAX_STREAM_BYTES) throw new Error("קובץ MSI לא תקין");
      this.miniStream = await this.readSectors(this.chain(root.start, this.fat, Math.ceil(MAX_STREAM_BYTES / this.sectorSize)));
    }
  }

  async read(name: string): Promise<Buffer | null> {
    const e = this.streams.get(name);
    if (!e || e.size > MAX_STREAM_BYTES) return null;
    if (e.size === 0) return Buffer.alloc(0);
    if (e.size < this.miniCutoff) {
      const sectors = this.chain(e.start, this.miniFat, Math.ceil(this.miniCutoff / this.miniSize) + 1);
      return Buffer.concat(
        sectors.map((s) => this.miniStream.subarray(s * this.miniSize, (s + 1) * this.miniSize))
      ).subarray(0, e.size);
    }
    const sectors = this.chain(e.start, this.fat, Math.ceil(MAX_STREAM_BYTES / this.sectorSize));
    return (await this.readSectors(sectors)).subarray(0, e.size);
  }
}

// MSI מקודד את שמות הזרמים: שני תווים בתוך תו אחד. טבלאות מסומנות בקידומת "!".
const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz._";

function decodeName(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    if (c === 0x4840) out += "!";
    else if (c >= 0x3800 && c < 0x4800) out += ALPHABET[(c - 0x3800) & 0x3f] + ALPHABET[(c - 0x3800) >> 6];
    else if (c >= 0x4800 && c < 0x4840) out += ALPHABET[c - 0x4800];
    else out += raw[i];
  }
  return out;
}

async function readProperties(file: CompoundFile): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const pool = await file.read("!_StringPool");
  const data = await file.read("!_StringData");
  const table = await file.read("!Property");
  if (!pool || !data || !table || pool.length < 4) return result;
  const refSize = pool.readUInt16LE(2) & 0x8000 ? 3 : 2;
  const codepage = pool.readUInt16LE(0);
  const strings: string[] = [""];
  let offset = 0;
  for (let p = 4; p + 4 <= pool.length; p += 4) {
    let length = pool.readUInt16LE(p);
    const refs = pool.readUInt16LE(p + 2);
    if (length === 0 && refs !== 0 && p + 8 <= pool.length) {
      length = pool.readUInt32LE(p + 4); // מחרוזת ארוכה במיוחד
      p += 4;
    }
    strings.push(data.toString(codepage === 65001 ? "utf8" : "latin1", offset, offset + length));
    offset += length;
  }
  // הטבלה שמורה לפי עמודות: קודם כל השמות, ואז כל הערכים
  const rows = Math.floor(table.length / (refSize * 2));
  const ref = (at: number) => strings[table.readUIntLE(at, refSize)] ?? "";
  for (let i = 0; i < rows; i++) result.set(ref(i * refSize), ref((rows + i) * refSize));
  return result;
}

async function iconFromStream(data: Buffer): Promise<Buffer | null> {
  if (data.length < 8) return null;
  const source = bufferSource(data);
  if (data.toString("ascii", 0, 2) === "MZ") return extractFromPe(source);
  if (isRasterImage(data)) return finalizePng(data);
  return extractFromIco(source);
}

export async function extractFromMsi(source: ByteSource): Promise<{ png: Buffer | null; appName?: string; versionName?: string }> {
  const file = await CompoundFile.open(source);
  const properties = await readProperties(file).catch(() => new Map<string, string>());
  const info = {
    appName: properties.get("ProductName") || undefined,
    versionName: properties.get("ProductVersion") || undefined
  };

  const iconStreams = Array.from(file.streams.values())
    .filter((e) => e.name.startsWith("Icon."))
    .sort((a, b) => b.size - a.size);
  const declared = properties.get("ARPPRODUCTICON");
  const ordered = [
    ...iconStreams.filter((e) => e.name === `Icon.${declared}`),
    ...iconStreams.filter((e) => e.name !== `Icon.${declared}`)
  ];
  for (const stream of ordered.slice(0, 8)) {
    try {
      const data = await file.read(stream.name);
      const png = data ? await iconFromStream(data) : null;
      if (png) return { ...info, png };
    } catch {
      // זרם פגום - מנסים את הבא
    }
  }
  return { ...info, png: null };
}
