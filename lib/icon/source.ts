// גישה אקראית לקובץ: קוראים רק את הבתים שצריך. כך אפשר לחלץ אייקון גם מקובץ התקנה של
// מאות מגה-בייט בלי להוריד את כולו מהאחסון (בקשות Range).

export interface ByteSource {
  size: number;
  // מחזיר בדיוק length בתים, או זורק אם הטווח חורג מהקובץ.
  read(offset: number, length: number): Promise<Buffer>;
}

function checkRange(size: number, offset: number, length: number) {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0 || offset + length > size) {
    throw new Error(`קריאה מחוץ לגבולות הקובץ (${offset}+${length} מתוך ${size})`);
  }
}

export function bufferSource(buf: Buffer): ByteSource {
  return {
    size: buf.length,
    async read(offset, length) {
      checkRange(buf.length, offset, length);
      return buf.subarray(offset, offset + length);
    }
  };
}

// חלון בתוך מקור אחר (קובץ שנשמר בלי דחיסה בתוך ZIP).
export function sliceSource(parent: ByteSource, start: number, size: number): ByteSource {
  checkRange(parent.size, start, size);
  return {
    size,
    async read(offset, length) {
      checkRange(size, offset, length);
      return parent.read(start + offset, length);
    }
  };
}

const BLOCK = 128 * 1024;
const MAX_CACHED_BLOCKS = 64;
const MAX_TOTAL_FETCH = 600 * 1024 * 1024;

// קריאה מכתובת HTTP שתומכת ב-Range (קישור חתום של R2). קריאות קטנות עוברות דרך מטמון בלוקים,
// כדי שפענוח של כותרות לא יהפוך למאות בקשות.
export function httpSource(url: string, size: number, signal?: AbortSignal): ByteSource {
  const blocks = new Map<number, Promise<Buffer>>();
  let fetched = 0;

  async function fetchRange(start: number, end: number): Promise<Buffer> {
    fetched += end - start;
    if (fetched > MAX_TOTAL_FETCH) throw new Error("נדרשה הורדה גדולה מדי מהאחסון");
    const res = await fetch(url, {
      signal,
      cache: "no-store",
      headers: { Range: `bytes=${start}-${end - 1}`, "Accept-Encoding": "identity" }
    });
    // 200 תקין רק אם ביקשנו את כל הקובץ - אחרת האחסון התעלם מה-Range ואסור לקרוא את התשובה כולה.
    if (res.status !== 206 && !(res.status === 200 && start === 0 && end === size)) {
      await res.body?.cancel().catch(() => {});
      throw new Error(`הורדה מהאחסון נכשלה (קוד ${res.status})`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length !== end - start) throw new Error("האחסון החזיר טווח חלקי");
    return buf;
  }

  function block(index: number): Promise<Buffer> {
    let p = blocks.get(index);
    if (!p) {
      p = fetchRange(index * BLOCK, Math.min(size, (index + 1) * BLOCK));
      blocks.set(index, p);
      if (blocks.size > MAX_CACHED_BLOCKS) blocks.delete(blocks.keys().next().value as number);
    }
    return p;
  }

  return {
    size,
    async read(offset, length) {
      checkRange(size, offset, length);
      if (length === 0) return Buffer.alloc(0);
      if (length > BLOCK * 2) return fetchRange(offset, offset + length);
      const first = Math.floor(offset / BLOCK);
      const last = Math.floor((offset + length - 1) / BLOCK);
      const parts: Buffer[] = [];
      for (let i = first; i <= last; i++) parts.push(await block(i));
      const joined = parts.length === 1 ? parts[0] : Buffer.concat(parts);
      const from = offset - first * BLOCK;
      return joined.subarray(from, from + length);
    }
  };
}
