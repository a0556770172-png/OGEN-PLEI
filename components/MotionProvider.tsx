"use client";
import { LazyMotion } from "framer-motion";

// framer-motion המלא (~110KB) נטען קודם בכל עמוד דרך התפריט והבאנרים. עכשיו כל הרכיבים משתמשים
// ב-m (רכיב קליל, מיובא כ-motion) והיכולות עצמן נטענות ברקע אחרי הציור הראשון.
// חשוב: רכיב חדש חייב לייבא `m as motion` ולא `motion` - אחרת הספרייה המלאה חוזרת לחבילה.
const loadFeatures = () => import("@/lib/motionFeatures").then((r) => r.default);

export default function MotionProvider({ children }: { children: React.ReactNode }) {
  return <LazyMotion features={loadFeatures}>{children}</LazyMotion>;
}
