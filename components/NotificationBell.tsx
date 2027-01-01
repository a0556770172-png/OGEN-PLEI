"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { cachedJson, invalidateJson } from "@/lib/clientSession";
import { useVisibleInterval } from "@/lib/useVisibleInterval";
import { useTabTitleBadge } from "@/lib/useTabTitleBadge";
import { Bell, MessageCircle, Siren, Package, Sparkles, Lightbulb, Users, ShieldAlert, KeyRound, CheckCheck, AlertTriangle, ServerCrash, Gem } from "lucide-react";

type Conversation = { type: "ticket" | "council"; id: string; title: string; unreadCount: number };
const READ_EVENT = "ogen-notif-read";
type FeedItem = { id: string; kind: string; title: string; body: string; url: string | null; seen_at: string | null; created_at: string };

// פעמון התראות בניווט לכל משתמש מחובר. שני מקורות:
//  1. מרכז ההתראות (feed) - מנויים: מפתח פרסם/עדכן, אפליקציה ציבורית חדשה, קטגוריה (ראו lib/notifications.ts)
//  2. הודעות שלא נקראו בשיחות (tickets / council) - כמו קודם
export default function NotificationBell({
  dashboardBase,
  isAdmin = false
}: {
  dashboardBase: string | null;
  isAdmin?: boolean;
}) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [feedUnread, setFeedUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  const load = useCallback(async () => {
    try {
      const [c, f] = await Promise.all([
        cachedJson("/api/notifications/unread", 20_000),
        cachedJson("/api/notifications/feed", 20_000)
      ]);
      if (!aliveRef.current) return;
      if (c) setConversations(c.conversations ?? []);
      if (f) {
        setFeed(f.items ?? []);
        setFeedUnread(f.unread ?? 0);
      }
    } catch {
      // כשל בטעינת ההתראות לא צריך לשבור שום דבר אחר בניווט
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  // כל דקה, ורק כשהלשונית מוצגת (קודם כל 25 שניות גם בלשוניות שברקע)
  useVisibleInterval(load, 60_000);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const convTotal = conversations.reduce((sum, c) => sum + c.unreadCount, 0);
  const total = convTotal + feedUnread;
  const hasUnread = total > 0 || feed.some((f) => !f.seen_at);

  useTabTitleBadge(total);
  // בלשונית ברקע בודקים בקצב איטי, כדי שהמספר בלשונית יתעדכן גם כשהאתר לא מוצג
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "hidden") load();
    }, 180_000);
    return () => clearInterval(t);
  }, [load]);
  // יש שני פעמונים בניווט (מחשב ונייד) - כשאחד מסמן כנקרא, גם השני מתעדכן
  useEffect(() => {
    window.addEventListener(READ_EVENT, load);
    return () => window.removeEventListener(READ_EVENT, load);
  }, [load]);

  async function markAllRead() {
    const calls = [
      fetch("/api/notifications/feed", { method: "POST" }),
      ...conversations.map((c) =>
        fetch(c.type === "ticket" ? `/api/tickets/${c.id}/mark-read` : `/api/council/threads/${c.id}/mark-read`, { method: "POST" })
      )
    ];
    const results = await Promise.all(calls.map((p) => p.then((r) => r.ok).catch(() => false)));
    invalidateJson("/api/notifications");
    if (results.every(Boolean)) {
      const now = new Date().toISOString();
      setConversations([]);
      setFeed((items) => items.map((f) => (f.seen_at ? f : { ...f, seen_at: now })));
      setFeedUnread(0);
    }
    window.dispatchEvent(new Event(READ_EVENT));
  }

  function hrefForConv(c: Conversation) {
    if (c.type === "council") return `${dashboardBase ?? "/dashboard/admin"}?tab=council`;
    if (dashboardBase) return `${dashboardBase}?tab=tickets`;
    return `/support?ticket=${c.id}`;
  }

  function openPanel() {
    const next = !open;
    setOpen(next);
    if (next && feedUnread > 0) {
      fetch("/api/notifications/feed", { method: "POST" }).catch(() => {});
      invalidateJson("/api/notifications");
      setFeedUnread(0);
    }
  }

  async function clearAll() {
    if (!confirm("לסמן את כל ההתראות כנפתרו ולנקות אותן?")) return;
    try {
      const res = await fetch("/api/notifications/feed", { method: "DELETE" });
      if (res.ok) {
        invalidateJson("/api/notifications");
        setFeed([]);
        setFeedUnread(0);
      } else {
        const j = await res.json().catch(() => ({}));
        alert(j.error || "לא הצלחנו לנקות את ההתראות. ודא שהעדכון פרוס והתחברת כמנהל בפועל.");
      }
    } catch {
      alert("שגיאת רשת בניקוי ההתראות.");
    }
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={openPanel}
        className="relative rounded-lg p-2 text-gray-400 transition hover:bg-surface2 hover:text-white"
        title="התראות"
      >
        <Bell className="h-5 w-5" />
        {total > 0 && (
          <span className="absolute -end-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
            {total > 99 ? "99+" : total}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute end-0 top-full z-50 mt-2 max-h-[70vh] w-80 overflow-y-auto rounded-xl border border-border bg-surface p-2 shadow-2xl">
          {hasUnread && (
            <button
              onClick={markAllRead}
              className="mb-1 flex w-full items-center justify-center gap-1.5 rounded-lg bg-primary/15 px-3 py-1.5 text-xs font-bold text-primary-light transition hover:bg-primary/25"
            >
              <CheckCheck className="h-3.5 w-3.5" /> סמן הכל כנקרא
            </button>
          )}
          {isAdmin && feed.length > 0 && (
            <button
              onClick={clearAll}
              className="mb-1 flex w-full items-center justify-center gap-1.5 rounded-lg bg-surface2/60 px-3 py-1.5 text-xs font-bold text-gray-400 transition hover:text-white"
            >
              <CheckCheck className="h-3.5 w-3.5" /> סמן הכל כנפתר
            </button>
          )}
          {feed.length === 0 && conversations.length === 0 ? (
            <p className="px-3 py-4 text-center text-sm text-gray-500">אין התראות חדשות</p>
          ) : (
            <div className="flex flex-col gap-1">
              {conversations.map((c) => (
                <Link
                  key={`${c.type}-${c.id}`}
                  href={hrefForConv(c)}
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-gray-300 transition hover:bg-surface2"
                >
                  {c.type === "council" ? (
                    <Siren className="h-4 w-4 shrink-0 text-gold" />
                  ) : (
                    <MessageCircle className="h-4 w-4 shrink-0 text-primary-light" />
                  )}
                  <span className="flex-1 truncate">{c.title}</span>
                  <span className="shrink-0 rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-bold text-red-400">{c.unreadCount}</span>
                </Link>
              ))}

              {feed.map((f) => (
                <Link
                  key={f.id}
                  href={f.url ?? "/"}
                  onClick={() => setOpen(false)}
                  className={`flex items-start gap-2.5 rounded-lg px-3 py-2 text-sm transition hover:bg-surface2 ${
                    f.seen_at ? "text-gray-400" : "text-gray-200"
                  }`}
                >
                  {f.kind === "pro_max" || f.kind === "site_update" ? (
                    <Gem className="mt-0.5 h-4 w-4 shrink-0 text-purple-400" />
                  ) : f.kind === "new_public" ? (
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  ) : f.kind === "forum_post" || f.kind === "forum_reply" ? (
                    <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                  ) : f.kind === "community_request" ? (
                    <Users className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  ) : f.kind === "bot_abuse" ? (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  ) : f.kind === "bot_notice" ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                  ) : f.kind === "bot_down" ? (
                    <ServerCrash className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  ) : f.kind === "password_reset" ? (
                    <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                  ) : (
                    <Package className="mt-0.5 h-4 w-4 shrink-0 text-primary-light" />
                  )}
                  <span className="flex-1">
                    <span className="block font-semibold leading-snug">{f.title}</span>
                    <span className="text-xs text-gray-500">{new Date(f.created_at).toLocaleDateString("he-IL")}</span>
                  </span>
                  {!f.seen_at && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" />}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
