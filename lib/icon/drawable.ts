// ציור "drawable" של אנדרואיד לתמונה: אייקון אדפטיבי (רקע + חזית), וקטור, שכבות, צורות,
// צבעים ותמונות. אנדרואיד מציירת את אלה בזמן ריצה - בקובץ עצמו אין תמונה מוכנה.
import sharp from "sharp";
import {
  isColor, isReference, numberOf, parseBinaryXml, TYPE_ATTRIBUTE, TYPE_FRACTION, TYPE_STRING,
  type ResValue, type XmlNode
} from "./axml";
import type { ResConfig, ResourceTable } from "./arsc";
import { isRasterImage, MAX_IMAGE_BYTES, openRaster } from "./image";
import type { Zip } from "./zip";

// חבילת APK אחת (בסיס או split) עם טבלת המשאבים שלה
export interface ApkPart {
  zip: Zip;
  table: ResourceTable | null;
}

interface Candidate {
  config: ResConfig;
  value: ResValue;
  part: ApkPart;
}

interface Context {
  parts: ApkPart[];
  depth: number;
  budget: { left: number }; // תקרה כוללת לפעולות ציור, נגד קבצים שמפנים לעצמם
}

interface Frame {
  size: number; // גודל הקנבס בפיקסלים
  dp: number; // גודל הקנבס ביחידות dp (108 באייקון אדפטיבי)
}

const MAX_DEPTH = 12;
const MAX_XML_BYTES = 4 * 1024 * 1024;
const FALLBACK_COLOR = 0xff808080;

// צבעי מערכת של אנדרואיד (android:color/...) שאינם נמצאים בקובץ עצמו
const FRAMEWORK_COLORS: Record<number, number> = {
  0x01060000: 0xffaaaaaa, 0x0106000b: 0xffffffff, 0x0106000c: 0xff000000, 0x0106000d: 0x00000000,
  0x0106000e: 0xff000000, 0x0106000f: 0xfff3f3f3
};

// ---------- פתרון משאבים ----------

function densityRank(density: number): number {
  if (density === 0xfffe) return 100000; // anydpi (אדפטיבי/וקטור)
  if (density === 0xffff) return 1; // nodpi
  return density || 160;
}

function preference(c: ResConfig): number {
  // ברירת מחדל לפני ווריאציות שפה/מצב לילה/מדינה, ואז צפיפות, ואז גרסת SDK
  const generic = (c.locale ? 0 : 4) + (c.night ? 0 : 2) + (c.mcc ? 0 : 1);
  return generic * 1e9 + densityRank(c.density) * 1000 + Math.min(c.sdk, 999);
}

// כל הערכים האפשריים של משאב (כולל מעקב אחרי הפניות), מהמועדף לפחות מועדף.
// budget מגביל את מספר החיפושים הכולל, כדי שקובץ עם הפניות מסתעפות לא יתקע את השרת
export function resolve(parts: ApkPart[], id: number, seen: Set<number> = new Set(), budget = { left: 300 }): Candidate[] {
  if (seen.has(id) || seen.size > 20 || budget.left-- <= 0) return [];
  seen.add(id);
  const found: Candidate[] = [];
  for (const part of parts) {
    for (const e of part.table?.lookup(id) ?? []) found.push({ ...e, part });
  }
  found.sort((a, b) => preference(b.config) - preference(a.config));
  const out: Candidate[] = [];
  for (const c of found) {
    if (isReference(c.value)) out.push(...resolve(parts, c.value.data, new Set(seen), budget));
    else out.push(c);
    if (out.length > 60) break;
  }
  return out;
}

export function resolveString(parts: ApkPart[], v: ResValue | undefined): string | undefined {
  if (!v) return undefined;
  if (v.type === TYPE_STRING) return v.str || undefined;
  if (!isReference(v)) return undefined;
  const all = resolve(parts, v.data);
  const preferred = all.find((c) => !c.config.locale && !c.config.mcc) ?? all[0];
  return preferred?.value.str || undefined;
}

// מספר שיכול להיות כתוב ישירות או כהפניה למשאב (integer / dimen / fraction)
function num(ctx: Context, v: ResValue | undefined, fallback: number): number {
  if (v && isReference(v)) v = resolve(ctx.parts, v.data)[0]?.value;
  return numberOf(v) ?? fallback;
}

async function readFile(ctx: Context, part: ApkPart, path: string, max: number): Promise<Buffer | null> {
  // הנתיב רשום בטבלה של part; ב-split ייתכן שהקובץ נמצא בחבילה אחרת
  for (const p of [part, ...ctx.parts]) {
    const entry = p.zip.get(path);
    if (entry) return p.zip.read(entry, max);
  }
  return null;
}

async function readXml(ctx: Context, part: ApkPart, path: string): Promise<XmlNode | null> {
  const buf = await readFile(ctx, part, path, MAX_XML_BYTES);
  if (!buf || isRasterImage(buf)) return null;
  try {
    return parseBinaryXml(buf);
  } catch {
    return null;
  }
}

// ---------- צבעים ומילויים ----------

type Paint = { color: number } | { gradient: XmlNode; part: ApkPart };

async function resolvePaint(ctx: Context, v: ResValue | undefined, part: ApkPart): Promise<Paint | null> {
  if (!v) return null;
  if (isColor(v)) return { color: v.data >>> 0 };
  if (v.type === TYPE_ATTRIBUTE) return { color: FALLBACK_COLOR };
  if (v.type === TYPE_STRING && v.str) return paintFromFile(ctx, part, v.str);
  if (!isReference(v) || v.data === 0) return null;
  if (v.data >>> 24 === 0x01) return { color: FRAMEWORK_COLORS[v.data] ?? FALLBACK_COLOR };
  for (const c of resolve(ctx.parts, v.data)) {
    if (isColor(c.value)) return { color: c.value.data >>> 0 };
    if (c.value.type === TYPE_ATTRIBUTE) return { color: FALLBACK_COLOR };
    if (c.value.type === TYPE_STRING && c.value.str) {
      const paint = await paintFromFile(ctx, c.part, c.value.str);
      if (paint) return paint;
    }
  }
  return null;
}

// קובץ צבע: מעבר צבעים (<gradient>) או רשימת מצבים (<selector>)
async function paintFromFile(ctx: Context, part: ApkPart, path: string): Promise<Paint | null> {
  if (ctx.budget.left-- <= 0 || ctx.depth > MAX_DEPTH) return null;
  const node = await readXml(ctx, part, path);
  if (!node) return null;
  if (node.name === "gradient") return { gradient: node, part };
  if (node.name === "selector") {
    const item = defaultItem(node);
    return item ? resolvePaint({ ...ctx, depth: ctx.depth + 1 }, item.attrs.get("color"), part) : null;
  }
  return null;
}

function defaultItem(node: XmlNode): XmlNode | undefined {
  const items = node.children.filter((c) => c.name === "item");
  return items.find((i) => !Array.from(i.attrs.keys()).some((k) => k.startsWith("state_"))) ?? items[items.length - 1];
}

const n = (x: number) => (Number.isFinite(x) ? String(Math.round(x * 10000) / 10000) : "0");
const rgb = (argb: number) => `#${(argb & 0xffffff).toString(16).padStart(6, "0")}`;
const alphaOf = (argb: number) => (argb >>> 24) / 255;

interface Box { x: number; y: number; w: number; h: number }

// מחזיר את ערך ה-fill/stroke של SVG, ומוסיף הגדרת מעבר צבעים ל-defs לפי הצורך
async function svgPaint(
  ctx: Context, paint: Paint, defs: string[], box: Box, shapeStyle: boolean
): Promise<{ value: string; opacity: number }> {
  if ("color" in paint) return { value: rgb(paint.color), opacity: alphaOf(paint.color) };
  const g = paint.gradient;
  const stops: { offset: number; color: number }[] = [];
  const colorOf = async (v: ResValue | undefined) => {
    const p = await resolvePaint({ ...ctx, depth: ctx.depth + 1 }, v, paint.part);
    return p && "color" in p ? p.color : null;
  };
  for (const item of g.children.filter((c) => c.name === "item").slice(0, 64)) {
    const color = await colorOf(item.attrs.get("color"));
    if (color !== null) stops.push({ offset: num(ctx, item.attrs.get("offset"), 0), color });
  }
  if (!stops.length) {
    const start = await colorOf(g.attrs.get("startColor"));
    const center = await colorOf(g.attrs.get("centerColor"));
    const end = await colorOf(g.attrs.get("endColor"));
    stops.push({ offset: 0, color: start ?? 0 });
    if (center !== null) stops.push({ offset: 0.5, color: center });
    stops.push({ offset: 1, color: end ?? 0 });
  }
  const id = `g${defs.length}`;
  const stopXml = stops
    .map((s) => `<stop offset="${n(s.offset)}" stop-color="${rgb(s.color)}" stop-opacity="${n(alphaOf(s.color))}"/>`)
    .join("");
  const type = num(ctx, g.attrs.get("type"), 0);
  if (type === 2) {
    // מעבר "מניפה" (sweep) לא קיים ב-SVG - משתמשים בצבע האמצעי
    const mid = stops[Math.floor(stops.length / 2)].color;
    return { value: rgb(mid), opacity: alphaOf(mid) };
  }
  if (type === 1) {
    const cx = shapeStyle ? box.x + box.w * num(ctx, g.attrs.get("centerX"), 0.5) : num(ctx, g.attrs.get("centerX"), 0);
    const cy = shapeStyle ? box.y + box.h * num(ctx, g.attrs.get("centerY"), 0.5) : num(ctx, g.attrs.get("centerY"), 0);
    const rv = g.attrs.get("gradientRadius");
    let r = num(ctx, rv, Math.max(box.w, box.h) / 2);
    if (shapeStyle && rv?.type === TYPE_FRACTION) r *= Math.min(box.w, box.h);
    defs.push(`<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n(cx)}" cy="${n(cy)}" r="${n(Math.max(r, 0.01))}">${stopXml}</radialGradient>`);
  } else {
    let x1: number, y1: number, x2: number, y2: number;
    if (shapeStyle) {
      const angle = (num(ctx, g.attrs.get("angle"), 0) * Math.PI) / 180;
      const dx = Math.round(Math.cos(angle));
      const dy = -Math.round(Math.sin(angle));
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      x1 = cx - (dx * box.w) / 2; y1 = cy - (dy * box.h) / 2;
      x2 = cx + (dx * box.w) / 2; y2 = cy + (dy * box.h) / 2;
    } else {
      x1 = num(ctx, g.attrs.get("startX"), 0); y1 = num(ctx, g.attrs.get("startY"), 0);
      x2 = num(ctx, g.attrs.get("endX"), 0); y2 = num(ctx, g.attrs.get("endY"), 0);
    }
    defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}">${stopXml}</linearGradient>`);
  }
  return { value: `url(#${id})`, opacity: 1 };
}

function renderSvg(size: number, viewBox: string, defs: string[], body: string): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${viewBox}"><defs>${defs.join("")}</defs>${body}</svg>`;
  return sharp(Buffer.from(svg)).resize(size, size).ensureAlpha().png().toBuffer();
}

// ---------- וקטור ----------

// pathData מגיע מקובץ שהועלה - משאירים רק תווים חוקיים לפני ההכנסה ל-SVG
const cleanPath = (d: string) => d.replace(/[^MmZzLlHhVvCcSsQqTtAaEe0-9+\-.,\s]/g, " ");

async function renderVector(ctx: Context, node: XmlNode, part: ApkPart, frame: Frame): Promise<Buffer | null> {
  const vw = num(ctx, node.attrs.get("viewportWidth"), 24);
  const vh = num(ctx, node.attrs.get("viewportHeight"), 24);
  if (!(vw > 0 && vh > 0)) return null;
  const defs: string[] = [];
  const box: Box = { x: 0, y: 0, w: vw, h: vh };
  let elements = 0;
  let clips = 0;
  let painted = 0;

  const walk = async (children: XmlNode[], depth: number): Promise<string> => {
    let out = "";
    let openClips = 0;
    for (const child of children) {
      if (++elements > 5000 || depth > 32) break;
      const a = child.attrs;
      const pathData = resolveString(ctx.parts, a.get("pathData"));
      if (child.name === "group") {
        const px = num(ctx, a.get("pivotX"), 0);
        const py = num(ctx, a.get("pivotY"), 0);
        const transform =
          `translate(${n(num(ctx, a.get("translateX"), 0) + px)} ${n(num(ctx, a.get("translateY"), 0) + py)}) ` +
          `rotate(${n(num(ctx, a.get("rotation"), 0))}) ` +
          `scale(${n(num(ctx, a.get("scaleX"), 1))} ${n(num(ctx, a.get("scaleY"), 1))}) translate(${n(-px)} ${n(-py)})`;
        out += `<g transform="${transform}">${await walk(child.children, depth + 1)}</g>`;
      } else if (child.name === "clip-path" && pathData) {
        const id = `c${clips++}`;
        defs.push(`<clipPath id="${id}"><path d="${cleanPath(pathData)}"/></clipPath>`);
        out += `<g clip-path="url(#${id})">`;
        openClips++;
      } else if (child.name === "path" && pathData) {
        let attrs = `d="${cleanPath(pathData)}"`;
        const fill = await resolvePaint(ctx, a.get("fillColor"), part);
        if (fill) {
          const f = await svgPaint(ctx, fill, defs, box, false);
          attrs += ` fill="${f.value}" fill-opacity="${n(f.opacity * num(ctx, a.get("fillAlpha"), 1))}"`;
          if (num(ctx, a.get("fillType"), 0) === 1) attrs += ` fill-rule="evenodd"`;
          painted++;
        } else {
          attrs += ` fill="none"`;
        }
        const strokeWidth = num(ctx, a.get("strokeWidth"), 0);
        const stroke = strokeWidth > 0 ? await resolvePaint(ctx, a.get("strokeColor"), part) : null;
        if (stroke) {
          const s = await svgPaint(ctx, stroke, defs, box, false);
          const cap = ["butt", "round", "square"][num(ctx, a.get("strokeLineCap"), 0)] ?? "butt";
          const join = ["miter", "round", "bevel"][num(ctx, a.get("strokeLineJoin"), 0)] ?? "miter";
          attrs +=
            ` stroke="${s.value}" stroke-opacity="${n(s.opacity * num(ctx, a.get("strokeAlpha"), 1))}" stroke-width="${n(strokeWidth)}"` +
            ` stroke-linecap="${cap}" stroke-linejoin="${join}" stroke-miterlimit="${n(num(ctx, a.get("strokeMiterLimit"), 4))}"`;
          painted++;
        }
        out += `<path ${attrs}/>`;
      }
    }
    return out + "</g>".repeat(openClips);
  };

  const body = await walk(node.children, 0);
  if (!painted) return null;
  const alpha = num(ctx, node.attrs.get("alpha"), 1);
  let png = await renderSvg(frame.size, `0 0 ${n(vw)} ${n(vh)}`, defs, `<g opacity="${n(alpha)}">${body}</g>`);
  const tint = node.attrs.get("tint");
  if (tint && tint.type !== TYPE_ATTRIBUTE) {
    const paint = await resolvePaint(ctx, tint, part);
    if (paint && "color" in paint && alphaOf(paint.color) > 0) png = await applyTint(png, paint.color);
  }
  return png;
}

async function applyTint(png: Buffer, color: number): Promise<Buffer> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    data[i] = (color >>> 16) & 0xff;
    data[i + 1] = (color >>> 8) & 0xff;
    data[i + 2] = color & 0xff;
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}

// ---------- צורות ----------

async function renderShape(ctx: Context, node: XmlNode, part: ApkPart, frame: Frame): Promise<Buffer | null> {
  const size = frame.size;
  const unit = size / frame.dp;
  const child = (name: string) => node.children.find((c) => c.name === name);
  const gradient = child("gradient");
  const solid = child("solid");
  const stroke = child("stroke");
  const corners = child("corners");
  const defs: string[] = [];
  const box: Box = { x: 0, y: 0, w: size, h: size };

  let fill = { value: "none", opacity: 1 };
  if (gradient) fill = await svgPaint(ctx, { gradient, part }, defs, box, true);
  else if (solid) {
    const paint = await resolvePaint(ctx, solid.attrs.get("color"), part);
    if (paint) fill = await svgPaint(ctx, paint, defs, box, true);
  }
  let strokeAttrs = "";
  let inset = 0;
  if (stroke) {
    const width = num(ctx, stroke.attrs.get("width"), 0) * unit;
    const paint = width > 0 ? await resolvePaint(ctx, stroke.attrs.get("color"), part) : null;
    if (paint) {
      const s = await svgPaint(ctx, paint, defs, box, true);
      inset = Math.min(width, size / 2) / 2;
      strokeAttrs = ` stroke="${s.value}" stroke-opacity="${n(s.opacity)}" stroke-width="${n(inset * 2)}"`;
    }
  }
  if (fill.value === "none" && !strokeAttrs) return null;

  const common = `fill="${fill.value}" fill-opacity="${n(fill.opacity)}"${strokeAttrs}`;
  const kind = num(ctx, node.attrs.get("shape"), 0);
  let body: string;
  if (kind === 1 || kind === 3) {
    body = `<ellipse cx="${size / 2}" cy="${size / 2}" rx="${n(size / 2 - inset)}" ry="${n(size / 2 - inset)}" ${common}/>`;
  } else {
    const radius = Math.max(
      ...["radius", "topLeftRadius", "topRightRadius", "bottomLeftRadius", "bottomRightRadius"].map((k) =>
        num(ctx, corners?.attrs.get(k), 0)
      )
    ) * unit;
    body = `<rect x="${n(inset)}" y="${n(inset)}" width="${n(size - inset * 2)}" height="${n(size - inset * 2)}" rx="${n(Math.min(radius, size / 2))}" ${common}/>`;
  }
  return renderSvg(size, `0 0 ${size} ${size}`, defs, body);
}

// ---------- הרכבה ----------

const emptyCanvas = (size: number) =>
  sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } });

// ממקם שכבה (בגודל w×h, בנקודה left,top) על קנבס ריבועי
async function place(layer: Buffer, size: number, left: number, top: number, w: number, h: number): Promise<Buffer | null> {
  const width = Math.max(1, Math.min(size * 3, Math.round(w)));
  const height = Math.max(1, Math.min(size * 3, Math.round(h)));
  let x = Math.round(left);
  let y = Math.round(top);
  let resized = await sharp(layer).resize(width, height, { fit: "fill" }).png().toBuffer();
  // sharp לא מאפשר שכבה שגולשת מהקנבס - חותכים את החלק הגלוי
  const cropX = Math.max(0, -x);
  const cropY = Math.max(0, -y);
  const visibleW = Math.min(width - cropX, size - Math.max(0, x));
  const visibleH = Math.min(height - cropY, size - Math.max(0, y));
  if (visibleW <= 0 || visibleH <= 0) return null;
  if (cropX || cropY || visibleW < width || visibleH < height) {
    resized = await sharp(resized).extract({ left: cropX, top: cropY, width: visibleW, height: visibleH }).png().toBuffer();
    x = Math.max(0, x);
    y = Math.max(0, y);
  }
  return emptyCanvas(size).composite([{ input: resized, left: x, top: y }]).png().toBuffer();
}

// התוכן של אלמנט עוטף: תכונת drawable/src, או אלמנט פנימי
async function renderChild(ctx: Context, node: XmlNode, part: ApkPart, frame: Frame): Promise<Buffer | null> {
  const ref = node.attrs.get("drawable") ?? node.attrs.get("src") ?? node.attrs.get("color");
  if (ref) return renderValue(ctx, ref, part, frame);
  for (const c of node.children) {
    const png = await renderElement(ctx, c, part, frame);
    if (png) return png;
  }
  return null;
}

async function renderAdaptive(ctx: Context, node: XmlNode, part: ApkPart, frame: Frame): Promise<Buffer | null> {
  const output = frame.size;
  const full = Math.round(output * 1.5); // שכבה = 108dp, החלק הגלוי = 72dp
  const layerFrame: Frame = { size: full, dp: 108 };
  const layer = async (name: string) => {
    const child = node.children.find((c) => c.name === name);
    return child ? renderChild(ctx, child, part, layerFrame) : null;
  };
  const foreground = await layer("foreground");
  if (!foreground) return null; // בלי חזית עדיף לנסות את תמונת הגיבוי
  const background =
    (await layer("background")) ??
    (await sharp({ create: { width: full, height: full, channels: 4, background: "#ffffff" } }).png().toBuffer());
  const composed = await sharp(background).composite([{ input: foreground }]).png().toBuffer();
  const offset = Math.round((full - output) / 2);
  const radius = Math.round(output * 0.22);
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${output}" height="${output}"><rect width="${output}" height="${output}" rx="${radius}" fill="#fff"/></svg>`
  );
  const cropped = await sharp(composed).extract({ left: offset, top: offset, width: output, height: output }).png().toBuffer();
  return sharp(cropped).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
}

async function renderLayers(ctx: Context, node: XmlNode, part: ApkPart, frame: Frame): Promise<Buffer | null> {
  const unit = frame.size / frame.dp;
  const layers: { input: Buffer }[] = [];
  for (const item of node.children.filter((c) => c.name === "item").slice(0, 24)) {
    const side = (k: string) => num(ctx, item.attrs.get(k), 0) * unit;
    const left = side("left");
    const top = side("top");
    let w = frame.size - left - side("right");
    let h = frame.size - top - side("bottom");
    let x = left;
    let y = top;
    // item עם רוחב/גובה מפורשים ממורכז בתוך השטח
    const ew = side("width");
    const eh = side("height");
    if (ew > 0) { x += (w - ew) / 2; w = ew; }
    if (eh > 0) { y += (h - eh) / 2; h = eh; }

    // <bitmap gravity="center"> שומר על הגודל הטבעי של התמונה
    const bitmap = item.children.find((c) => c.name === "bitmap");
    const gravity = num(ctx, (bitmap ?? item).attrs.get("gravity"), 0);
    if (gravity === 0x11 && ew <= 0 && eh <= 0) {
      const natural = await naturalSize(ctx, (bitmap ?? item).attrs.get(bitmap ? "src" : "drawable"), frame);
      if (natural) {
        x += (w - natural.w) / 2;
        y += (h - natural.h) / 2;
        w = natural.w;
        h = natural.h;
      }
    }
    const png = await renderChild(ctx, item, part, frame);
    if (!png) continue;
    const placed = await place(png, frame.size, x, y, w, h);
    if (placed) layers.push({ input: placed });
  }
  if (!layers.length) return null;
  return emptyCanvas(frame.size).composite(layers).png().toBuffer();
}

// גודל תמונה על המסך (בפיקסלים של הקנבס) לפי הצפיפות שבה היא שמורה
async function naturalSize(ctx: Context, v: ResValue | undefined, frame: Frame): Promise<{ w: number; h: number } | null> {
  if (!v || !isReference(v)) return null;
  for (const c of resolve(ctx.parts, v.data)) {
    const d = c.config.density;
    if (c.value.type !== TYPE_STRING || !c.value.str || d >= 0xfffe) continue;
    const buf = await readFile(ctx, c.part, c.value.str, MAX_IMAGE_BYTES);
    if (!buf || !isRasterImage(buf)) continue;
    const meta = await openRaster(buf).metadata();
    if (!meta.width || !meta.height) continue;
    const scale = (160 / (d || 160)) * (frame.size / frame.dp);
    return { w: meta.width * scale, h: meta.height * scale };
  }
  return null;
}

export async function renderElement(ctx: Context, node: XmlNode, part: ApkPart, frame: Frame): Promise<Buffer | null> {
  if (ctx.budget.left-- <= 0 || ctx.depth > MAX_DEPTH) return null;
  const inner: Context = { ...ctx, depth: ctx.depth + 1 };
  switch (node.name) {
    case "adaptive-icon":
    case "maskable-icon":
      return renderAdaptive(inner, node, part, frame);
    case "vector":
      return renderVector(inner, node, part, frame);
    case "shape":
      return renderShape(inner, node, part, frame);
    case "layer-list":
    case "transition":
      return renderLayers(inner, node, part, frame);
    case "selector":
    case "animated-selector": {
      const item = defaultItem(node);
      return item ? renderChild(inner, item, part, frame) : null;
    }
    case "ripple":
    case "level-list":
    case "animation-list": {
      for (const item of node.children.filter((c) => c.name === "item")) {
        const png = await renderChild(inner, item, part, frame);
        if (png) return png;
      }
      return null;
    }
    case "inset": {
      const png = await renderChild(inner, node, part, frame);
      if (!png) return null;
      const side = (k: string) => {
        let v = node.attrs.get(k) ?? node.attrs.get("inset");
        if (v && isReference(v)) v = resolve(ctx.parts, v.data)[0]?.value;
        const x = numberOf(v) ?? 0;
        return v?.type === TYPE_FRACTION ? x * frame.size : x * (frame.size / frame.dp);
      };
      const left = side("insetLeft");
      const top = side("insetTop");
      return place(png, frame.size, left, top, frame.size - left - side("insetRight"), frame.size - top - side("insetBottom"));
    }
    default:
      // bitmap / color / rotate / scale / clip / animated-vector ועוד: עוטפים של תוכן אחד
      return renderChild(inner, node, part, frame);
  }
}

async function renderFile(ctx: Context, part: ApkPart, path: string, frame: Frame): Promise<Buffer | null> {
  const buf = await readFile(ctx, part, path, MAX_IMAGE_BYTES);
  if (!buf) return null;
  if (isRasterImage(buf)) {
    return openRaster(buf)
      .resize(frame.size, frame.size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .ensureAlpha()
      .png()
      .toBuffer();
  }
  let node: XmlNode;
  try {
    node = parseBinaryXml(buf);
  } catch {
    return null;
  }
  return renderElement(ctx, node, part, frame);
}

export async function renderValue(ctx: Context, v: ResValue, part: ApkPart, frame: Frame): Promise<Buffer | null> {
  if (ctx.budget.left-- <= 0 || ctx.depth > MAX_DEPTH) return null;
  const inner: Context = { ...ctx, depth: ctx.depth + 1 };
  const solid = (color: number) =>
    sharp({
      create: {
        width: frame.size,
        height: frame.size,
        channels: 4,
        background: { r: (color >>> 16) & 0xff, g: (color >>> 8) & 0xff, b: color & 0xff, alpha: alphaOf(color) }
      }
    }).png().toBuffer();

  if (isColor(v)) return solid(v.data >>> 0);
  if (v.type === TYPE_ATTRIBUTE) return null;
  if (v.type === TYPE_STRING) return v.str ? renderFile(inner, part, v.str, frame) : null;
  if (!isReference(v) || v.data === 0) return null;
  if (v.data >>> 24 === 0x01) {
    const color = FRAMEWORK_COLORS[v.data];
    return color === undefined ? null : solid(color);
  }
  // מנסים את האפשרויות לפי סדר העדפה, עד שאחת מצליחה להצטייר
  for (const c of resolve(ctx.parts, v.data).slice(0, 12)) {
    try {
      const png = await renderValue(inner, c.value, c.part, frame);
      if (png) return png;
    } catch {
      // ממשיכים לאפשרות הבאה
    }
  }
  return null;
}

export function newContext(parts: ApkPart[]): Context {
  return { parts, depth: 0, budget: { left: 600 } };
}
