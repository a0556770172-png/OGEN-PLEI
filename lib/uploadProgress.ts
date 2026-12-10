"use client";

// מעקב אמיתי אחרי העלאה: אחוזים, מהירות וזמן שנותר - על בסיס הבייטים שבאמת נשלחו לאחסון.
// מטפל בכמה קבצים בבת אחת (האפליקציה, אייקון, צילומי מסך, סרטון) כמדד אחד משותף.

export type UploadSnapshot = {
  percent: number; // 0-100, לפי בייטים שנשלחו מתוך כל מה שנשלח בהעלאה
  loadedBytes: number;
  totalBytes: number;
  bytesPerSec: number | null; // null עד שיש מדידה מספיקה
  etaSec: number | null; // null עד שיש הערכה אמינה
};

type Sample = { t: number; bytes: number };

// חלון מדידה למהירות: מהירות מחושבת על 5 השניות האחרונות, כדי שהערכה תגיב לשינויים ברשת
const WINDOW_MS = 5000;
// מתחת לשנייה של מדידה - לא מציגים מהירות (מספרים קטנים מדי מטעים)
const MIN_MEASURE_MS = 1000;
// לפני 1.5 שניות מההתחלה לא מציגים זמן שנותר
const MIN_ELAPSED_MS = 1500;

export class UploadTracker {
  private totals = new Map<string, number>();
  private loaded = new Map<string, number>();
  private samples: Sample[] = [];
  private smoothedSpeed: number | null = null;
  private startedAt = 0;

  constructor(private onUpdate: (snapshot: UploadSnapshot) => void) {}

  /** מתחילים העלאה: רשימת החלקים שצפויים להישלח (גודל בבייטים לכל אחד). */
  begin(parts: Array<{ id: string; size: number }>) {
    this.totals.clear();
    this.loaded.clear();
    this.samples = [];
    this.smoothedSpeed = null;
    this.startedAt = performance.now();
    for (const p of parts) this.totals.set(p.id, Math.max(0, p.size));
    this.emit();
  }

  /** עדכון מההעלאה של חלק מסוים (loaded = בייטים שנשלחו עד כה באותו חלק). */
  report(id: string, loaded: number) {
    const total = this.totals.get(id) ?? 0;
    this.loaded.set(id, Math.min(Math.max(0, loaded), total));
    this.emit();
  }

  /** חלק שנכשל או דולג (למשל אייקון שלא עלה) - לא נספר בסך הכול, כדי שהאחוזים לא ייתקעו. */
  skip(id: string) {
    this.totals.delete(id);
    this.loaded.delete(id);
    this.emit();
  }

  /** קריאה תקופתית (כל שנייה) כדי שזמן השארות והמהירות יתעדכנו גם כשהרשת מושהית. */
  tick() {
    if (this.totals.size) this.emit();
  }

  snapshot(): UploadSnapshot {
    const now = performance.now();
    const totalBytes = this.sumOf(this.totals);
    const loadedBytes = Math.min(this.sumOf(this.loaded), totalBytes);
    const percent = totalBytes > 0 ? Math.min(100, (loadedBytes / totalBytes) * 100) : 0;

    // מדידה חדשה לחלון מהיר
    this.samples.push({ t: now, bytes: loadedBytes });
    while (this.samples.length > 2 && now - this.samples[0].t > WINDOW_MS) this.samples.shift();
    const first = this.samples[0];
    const span = now - first.t;
    if (span >= MIN_MEASURE_MS) {
      const instant = ((loadedBytes - first.bytes) / span) * 1000;
      if (instant > 0) {
        // החלקה (EMA) כדי שהמספרים לא יקפצו בכל דגימה
        this.smoothedSpeed = this.smoothedSpeed === null ? instant : this.smoothedSpeed * 0.7 + instant * 0.3;
      } else if (instant === 0 && span >= WINDOW_MS) {
        // אין התקדמות בחלון מלא - המהירות האמיתית ירדה לאפס
        this.smoothedSpeed = 0;
      }
    }

    const speed = this.smoothedSpeed && this.smoothedSpeed > 0 ? this.smoothedSpeed : null;
    const elapsed = now - this.startedAt;
    const remaining = totalBytes - loadedBytes;
    const etaSec = speed && elapsed >= MIN_ELAPSED_MS && loadedBytes > 0 ? remaining / speed : null;

    return {
      percent,
      loadedBytes,
      totalBytes,
      bytesPerSec: speed,
      etaSec
    };
  }

  private emit() {
    this.onUpdate(this.snapshot());
  }

  private sumOf(map: Map<string, number>) {
    let sum = 0;
    for (const v of map.values()) sum += v;
    return sum;
  }
}

/** גודל קריא בעברית: KB / MB / GB. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** זמן שנותר בעברית, מעוגל כלפי מעלה (לא מציגים "0 שניות" בזמן שעדיין מעלים). */
export function formatEta(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds));
  if (s < 60) return `כ-${s} שניות`;
  const m = Math.ceil(s / 60);
  if (m < 60) return `כ-${m} דקות`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `כ-${h} שעות ו-${rest} דקות` : `כ-${h} שעות`;
}
