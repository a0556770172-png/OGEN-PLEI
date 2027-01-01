"use client";
import { useEffect } from "react";

// מספר ההתראות בלשונית הדפדפן: "(3) עוגן פליי". Next מחליף את כותרת הדף בכל ניווט, ולכן
// מאזינים לשינויים ב-<head> ומוסיפים את המספר מחדש.
let count = 0;
let users = 0;
let observer: MutationObserver | null = null;

const PREFIX = /^\(\d+\+?\) /;

function apply() {
  const clean = document.title.replace(PREFIX, "");
  const next = count > 0 ? `(${count > 99 ? "99+" : count}) ${clean}` : clean;
  // כותבים רק כשיש שינוי, אחרת ה-observer היה מפעיל את עצמו בלי סוף
  if (document.title !== next) document.title = next;
}

export function useTabTitleBadge(total: number) {
  useEffect(() => {
    users++;
    if (!observer) {
      observer = new MutationObserver(apply);
      observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    }
    return () => {
      users--;
      if (users === 0) {
        count = 0;
        observer?.disconnect();
        observer = null;
        apply();
      }
    };
  }, []);

  useEffect(() => {
    count = total;
    apply();
  }, [total]);
}
