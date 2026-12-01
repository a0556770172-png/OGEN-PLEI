// פענוח ה-XML הבינארי של אנדרואיד (AndroidManifest.xml וקבצי drawable מקומפלים).

export interface ResValue {
  type: number;
  data: number;
  str?: string;
}

export interface XmlNode {
  name: string;
  attrs: Map<string, ResValue>;
  children: XmlNode[];
}

export const TYPE_REFERENCE = 0x01;
export const TYPE_ATTRIBUTE = 0x02;
export const TYPE_STRING = 0x03;
export const TYPE_FLOAT = 0x04;
export const TYPE_DIMENSION = 0x05;
export const TYPE_FRACTION = 0x06;
export const TYPE_DYNAMIC_REFERENCE = 0x07;

export const isReference = (v: ResValue) => v.type === TYPE_REFERENCE || v.type === TYPE_DYNAMIC_REFERENCE;
export const isColor = (v: ResValue) => v.type >= 0x1c && v.type <= 0x1f;

// מאגר מחרוזות (משותף ל-XML ולטבלת המשאבים). מפוענח לפי דרישה.
export function stringPool(buf: Buffer, start: number): (index: number) => string {
  const headerSize = buf.readUInt16LE(start + 2);
  const count = buf.readUInt32LE(start + 8);
  const utf8 = (buf.readUInt32LE(start + 16) & 0x100) !== 0;
  const stringsStart = start + buf.readUInt32LE(start + 20);
  return (index: number) => {
    if (index < 0 || index >= count) return "";
    try {
      let p = stringsStart + buf.readUInt32LE(start + headerSize + index * 4);
      if (utf8) {
        p += buf[p] & 0x80 ? 2 : 1; // אורך ב-UTF-16, לא נדרש
        let len = buf[p++];
        if (len & 0x80) len = ((len & 0x7f) << 8) | buf[p++];
        return buf.toString("utf8", p, p + len);
      }
      let len = buf.readUInt16LE(p);
      p += 2;
      if (len & 0x8000) {
        len = ((len & 0x7fff) << 16) | buf.readUInt16LE(p);
        p += 2;
      }
      return buf.toString("utf16le", p, p + len * 2);
    } catch {
      return "";
    }
  };
}

// כלים לערפול מוחקים לעיתים את שמות התכונות ומשאירים רק את המזהה הקבוע של אנדרואיד.
const ANDROID_ATTRS: Record<number, string> = {
  0x01010001: "label", 0x01010002: "icon", 0x01010003: "name", 0x0101000e: "enabled", 0x010100af: "gravity",
  0x01010119: "src", 0x01010121: "tint", 0x01010155: "height", 0x01010159: "width",
  0x01010199: "drawable", 0x0101019a: "shape", 0x0101019d: "startColor", 0x0101019e: "endColor",
  0x010101a0: "angle", 0x010101a1: "type", 0x010101a2: "centerX", 0x010101a3: "centerY",
  0x010101a4: "gradientRadius", 0x010101a5: "color", 0x010101a8: "radius", 0x010101a9: "topLeftRadius",
  0x010101aa: "topRightRadius", 0x010101ab: "bottomLeftRadius", 0x010101ac: "bottomRightRadius",
  0x010101ad: "left", 0x010101ae: "top", 0x010101af: "right", 0x010101b0: "bottom",
  0x010101b5: "pivotX", 0x010101b6: "pivotY", 0x010101b7: "insetLeft", 0x010101b8: "insetRight",
  0x010101b9: "insetTop", 0x010101ba: "insetBottom", 0x0101020b: "centerColor", 0x0101021c: "versionName",
  0x0101031f: "alpha", 0x01010324: "scaleX", 0x01010325: "scaleY", 0x01010326: "rotation",
  0x01010402: "viewportWidth", 0x01010403: "viewportHeight", 0x01010404: "fillColor", 0x01010405: "pathData",
  0x01010406: "strokeColor", 0x01010407: "strokeWidth", 0x0101040b: "strokeLineCap",
  0x0101040c: "strokeLineJoin", 0x0101040d: "strokeMiterLimit", 0x0101045a: "translateX",
  0x0101045b: "translateY", 0x010104b5: "inset", 0x010104cb: "strokeAlpha", 0x010104cc: "fillAlpha",
  0x01010510: "startX", 0x01010511: "startY", 0x01010512: "endX", 0x01010513: "endY",
  0x01010514: "offset", 0x0101051e: "fillType", 0x0101052c: "roundIcon"
};
// מצבי תצוגה (selector) - מזהים 0x0101009c-0x010100aa ועוד
for (let id = 0x0101009c; id <= 0x010100aa; id++) ANDROID_ATTRS[id] = `state_${id.toString(16)}`;

const MAX_NODES = 100_000;

export function parseBinaryXml(buf: Buffer): XmlNode {
  if (buf.length < 8) throw new Error("XML בינארי קצר מדי");
  let strings: (i: number) => string = () => "";
  let resourceIds: number[] = [];
  const root: XmlNode = { name: "", attrs: new Map(), children: [] };
  const stack: XmlNode[] = [root];
  let nodes = 0;

  let p = buf.readUInt16LE(2);
  while (p + 8 <= buf.length) {
    const type = buf.readUInt16LE(p);
    const headerSize = buf.readUInt16LE(p + 2);
    const size = buf.readUInt32LE(p + 4);
    if (size < 8 || p + size > buf.length) break;

    if (type === 0x0001) {
      strings = stringPool(buf, p);
    } else if (type === 0x0180) {
      resourceIds = [];
      for (let q = p + headerSize; q + 4 <= p + size; q += 4) resourceIds.push(buf.readUInt32LE(q));
    } else if (type === 0x0102) {
      if (++nodes > MAX_NODES || stack.length > 200) throw new Error("XML מורכב מדי");
      const ext = p + headerSize;
      const node: XmlNode = { name: strings(buf.readUInt32LE(ext + 4)), attrs: new Map(), children: [] };
      const attrStart = buf.readUInt16LE(ext + 8);
      const attrSize = buf.readUInt16LE(ext + 10) || 20;
      const attrCount = buf.readUInt16LE(ext + 12);
      for (let i = 0; i < attrCount; i++) {
        const a = ext + attrStart + i * attrSize;
        if (a + 20 > p + size) break;
        const nameIndex = buf.readUInt32LE(a + 4);
        const name = ANDROID_ATTRS[resourceIds[nameIndex]] ?? strings(nameIndex);
        const dataType = buf[a + 15];
        const data = buf.readUInt32LE(a + 16);
        const value: ResValue = { type: dataType, data };
        if (dataType === TYPE_STRING) value.str = strings(data);
        if (name && !node.attrs.has(name)) node.attrs.set(name, value);
      }
      stack[stack.length - 1].children.push(node);
      stack.push(node);
    } else if (type === 0x0103) {
      if (stack.length > 1) stack.pop();
    }
    p += size;
  }
  const first = root.children[0];
  if (!first) throw new Error("XML בינארי ריק או לא תקין");
  return first;
}

// ---------- ערכים ----------
const RADIX = [1 / 256, 1 / 32768, 1 / 8388608, 1 / 2147483648];

function complexToFloat(data: number): number {
  return (data & 0xffffff00 | 0) * RADIX[(data >> 4) & 3];
}

// מספר: float / שלם / מידה (dp) / שבר (0..1)
export function numberOf(v: ResValue | undefined): number | undefined {
  if (!v) return undefined;
  if (v.type === TYPE_FLOAT) {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(v.data >>> 0);
    const f = b.readFloatLE(0);
    return Number.isFinite(f) ? f : undefined;
  }
  if (v.type === TYPE_DIMENSION || v.type === TYPE_FRACTION) return complexToFloat(v.data);
  if (v.type >= 0x10 && v.type <= 0x12) return v.data | 0;
  if (v.type === TYPE_STRING && v.str) {
    const n = parseFloat(v.str);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}
