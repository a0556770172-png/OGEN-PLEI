// שעון ישראל, ומתי לא שולחים ולא מאשרים אוטומטית (שבת). פונקציות טהורות.
export function israelNow(now = new Date()): { day: string; weekday: string; hour: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jerusalem",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      hourCycle: "h23"
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value])
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, weekday: parts.weekday, hour: Number(parts.hour) };
}

// מיום שישי 15:00 עד מוצאי שבת 22:00 - בלי SMS ובלי אישור אוטומטי. חגים לא מזוהים.
export function isShabbat(now = new Date()): boolean {
  const { weekday, hour } = israelNow(now);
  return (weekday === "Fri" && hour >= 15) || (weekday === "Sat" && hour < 22);
}

// שעת הדוח היומי: 21:00, בשישי 13:00, במוצאי שבת 22:00.
export function dailyReportDue(now = new Date()): boolean {
  const { weekday, hour } = israelNow(now);
  if (isShabbat(now)) return false;
  if (weekday === "Fri") return hour >= 13;
  if (weekday === "Sat") return hour >= 22;
  return hour >= 21;
}
