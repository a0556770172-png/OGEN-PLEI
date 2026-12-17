"use client";
import { useEffect, useState } from "react";

// רשימות ארוכות (אלפי משתמשים/אפליקציות) בפאנלי הניהול: ציור של כל השורות בבת אחת - כל אחת עם
// עשרות כפתורים - הוא מה שהפך את הכניסה ללשונית ואת ההקלדה בחיפוש לאיטיים. מציגים רק את
// ה-step הראשונים וכפתור "הצג עוד"; כל שינוי בחיפוש (resetKey) מחזיר להתחלה.
export function useShowMore<T>(list: T[], step: number, resetKey: unknown) {
  const [count, setCount] = useState(step);
  useEffect(() => {
    setCount(step);
  }, [resetKey, step]);

  const visible = list.length > count ? list.slice(0, count) : list;
  const remaining = list.length - visible.length;

  const button =
    remaining > 0 ? (
      <button
        type="button"
        onClick={() => setCount((c) => c + step)}
        className="mx-auto my-3 rounded-xl border border-border bg-surface2 px-5 py-2 text-sm font-bold text-gray-300 hover:text-white"
      >
        הצג עוד {Math.min(step, remaining).toLocaleString("he-IL")} (נשארו {remaining.toLocaleString("he-IL")})
      </button>
    ) : null;

  return { visible, button };
}
