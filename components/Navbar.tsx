"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { m as motion } from "framer-motion";
import { LayoutDashboard, LogOut, Menu, X, ShieldCheck, User } from "lucide-react";
import { getBrowserSupabase } from "@/lib/supabase/lazy";
import type { Profile } from "@/types/database";
import ThemeToggle from "@/components/ThemeToggle";
import LanguageToggle from "@/components/LanguageToggle";
import AppearanceMenu from "@/components/AppearanceMenu";
import PushNotificationsSetup from "@/components/PushNotificationsSetup";
import NotificationBell from "@/components/NotificationBell";
import { getMe, onMeChange, refreshMe, cachedJson, invalidateJson } from "@/lib/clientSession";
import { PlanIcon } from "@/components/PlanBadge";
import { planName } from "@/lib/constants";

// "ביקור אחרון" מעודכן לכל היותר פעם בדקה (ולא בכל ניווט), וכתובת תמונת הפרופיל נשמרת לכמה דקות.
let lastBeat = 0;
let avatarCache: { key: string; url: string | null; at: number } | null = null;

async function getAvatarUrlCached(key: string): Promise<string | null> {
  if (avatarCache && avatarCache.key === key && Date.now() - avatarCache.at < 240_000) return avatarCache.url;
  try {
    const res = await fetch("/api/profile/avatar-url");
    const json = await res.json();
    avatarCache = { key, url: json.url ?? null, at: Date.now() };
    return avatarCache.url;
  } catch {
    return null;
  }
}

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  // כניסה מעמוד מסוים (למשל אפליקציה) מחזירה בדיוק אליו אחרי ההתחברות. לא מחזירים לדפי התחברות/הרשמה עצמם.
  const loginHref =
    pathname && pathname !== "/" && !/^\/(login|signup|auth|welcome|reset-password|banned)/.test(pathname)
      ? `/login?redirect=${encodeURIComponent(pathname)}`
      : "/login";
  const [profile, setProfile] = useState<Profile | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const { user, profile: p } = await getMe();
      if (!active) return;
      if (!user || !p) {
        setProfile(null);
        setAvatarUrl(null);
        setLoading(false);
        return;
      }
      setProfile(p);
      setLoading(false);
      if (p.avatar_key) {
        const url = await getAvatarUrlCached(p.avatar_key);
        if (active) setAvatarUrl(url);
      } else if (active) {
        // למנהל בפועל בלי תמונת פרופיל משלו - לוגו האתר משמש כברירת מחדל.
        setAvatarUrl(p.role === "admin" ? "/logo-512.png" : null);
      }
    }
    load();
    const off = onMeChange(() => load());
    return () => { active = false; off(); };
  }, []);

  // מעדכן "ביקור אחרון" - לא קריטי, נכשל בשקט, ולא יותר מפעם בדקה
  useEffect(() => {
    if (!profile) return;
    const now = Date.now();
    if (now - lastBeat < 60_000) return;
    lastBeat = now;
    fetch("/api/profile/heartbeat", { method: "POST" }).catch(() => {});
  }, [pathname, profile?.id]);

  async function logout() {
    const supabase = await getBrowserSupabase();
    await supabase.auth.signOut();
    refreshMe();
    router.push("/");
    router.refresh();
  }

  // "אזור מפתח" עבר לתוך עמוד הפרופיל (ראו /profile) ואינו קישור נפרד בתפריט יותר.
  // מי שהוא גם מפתח וגם פיקוח (is_moderator מתווסף על גבי role, לא מחליף אותו) מקבל
  // גם קישור ניהול/פיקוח ליד הפרופיל, כדי לא לאבד גישה לאף אחד מהם.
  const adminHref = profile?.role === "admin" ? "/dashboard/admin" : null;
  const moderatorHref = profile?.is_moderator && profile.role !== "admin" ? "/dashboard/moderator" : null;

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-bg/95 backdrop-blur-xl md:bg-bg/80">
      <div className="mx-auto grid max-w-7xl grid-cols-[1fr_auto_1fr] items-center px-4 py-3 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2 group justify-self-start">
          <motion.div
            whileHover={{ rotate: -8, scale: 1.08 }}
            className="flex h-9 w-9 items-center justify-center rounded-xl shadow-glow"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.svg" alt="עוגן פליי" className="h-9 w-9" />
          </motion.div>
          <span className="text-lg font-black tracking-tight">
            עוגן <span className="text-gradient">פליי</span>
          </span>
        </Link>

        <nav className="col-start-2 hidden items-center gap-6 justify-self-center md:flex">
          {!loading && !profile && (
            <>
              <Link href="/signup/user" className="btn-primary text-sm">הרשמה</Link>
              <Link href={loginHref} className="text-sm font-medium text-gray-300 transition hover:text-white">
                כניסה
              </Link>
            </>
          )}
          <Link href="/" className="text-sm font-medium text-gray-300 transition hover:text-white">
            החנות
          </Link>
          <Link href="/users" className="text-sm font-medium text-gray-300 transition hover:text-white">
            משתמשים
          </Link>
          <Link href="/community" className="text-sm font-medium text-gray-300 transition hover:text-white">
            בקשות קהילה
          </Link>
          <Link href="/about" className="text-sm font-medium text-gray-300 transition hover:text-white">
            הסברים
          </Link>
          <Link href="/site-rules" className="text-sm font-medium text-gray-300 transition hover:text-white">
            חוקי האתר
          </Link>
          {!loading && profile && (
            <div className="flex items-center gap-3">
              <NotificationBell dashboardBase={adminHref ?? moderatorHref ?? null} isAdmin={profile?.role === "admin"} />
              <Link href="/profile" className="flex items-center gap-2 text-sm text-gray-400 transition hover:text-white">
                <div className="relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface2 ring-1 ring-border">
                  {avatarUrl ? (
                    <Image src={avatarUrl} alt={profile.username} fill sizes="28px" className="object-cover" />
                  ) : (
                    <User className="h-3.5 w-3.5 text-primary-light" />
                  )}
                </div>
                <span>
                  שלום, <span className="font-bold text-white">{profile.username}</span>
                  {profile.role === "developer" && (
                    <span className={`ms-1 inline-flex items-center gap-1 text-xs ${profile.is_pro_max ? "text-purple-400" : "text-primary-light"}`}>
                      {profile.is_pro_max && <PlanIcon isProMax className="h-3 w-3" />}({planName(profile)})
                    </span>
                  )}
                </span>
              </Link>
              <PushNotificationsSetup />
              {adminHref && (
                <Link href={adminHref} className="btn-ghost text-sm">
                  <LayoutDashboard className="h-4 w-4" /> ניהול
                </Link>
              )}
              {moderatorHref && (
                <Link href={moderatorHref} className="btn-ghost text-sm">
                  <ShieldCheck className="h-4 w-4" /> פיקוח
                </Link>
              )}
              <button onClick={logout} className="btn-ghost text-sm">
                <LogOut className="h-4 w-4" />
                יציאה
              </button>
            </div>
          )}
          <LanguageToggle />
          <AppearanceMenu />
          <ThemeToggle />
        </nav>

        <div className="flex items-center gap-2 justify-self-end md:hidden">
          {!loading && profile && <NotificationBell dashboardBase={adminHref ?? moderatorHref ?? null} isAdmin={profile?.role === "admin"} />}
          <LanguageToggle />
          <AppearanceMenu />
          <ThemeToggle />
          <button onClick={() => setOpen((o) => !o)}>
            {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
      </div>

      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          className="border-t border-border/60 px-4 py-4 md:hidden"
        >
          <div className="flex flex-col gap-3">
            {!profile ? (
              <>
                <Link href="/signup/user" onClick={() => setOpen(false)}>הרשמה</Link>
                <Link href={loginHref} onClick={() => setOpen(false)}>כניסה</Link>
              </>
            ) : null}
            <Link href="/" onClick={() => setOpen(false)}>החנות</Link>
            <Link href="/users" onClick={() => setOpen(false)}>משתמשים</Link>
            <Link href="/community" onClick={() => setOpen(false)}>בקשות קהילה</Link>
            <Link href="/about" onClick={() => setOpen(false)}>הסברים</Link>
            <Link href="/site-rules" onClick={() => setOpen(false)}>חוקי האתר</Link>
            {profile && (
              <>
                <Link href="/profile" onClick={() => setOpen(false)}>הפרופיל שלי</Link>
                {adminHref && <Link href={adminHref} onClick={() => setOpen(false)}>ניהול</Link>}
                {moderatorHref && <Link href={moderatorHref} onClick={() => setOpen(false)}>פיקוח</Link>}
                <div className="py-1"><PushNotificationsSetup variant="full" /></div>
                <button onClick={logout} className="text-right text-red-400">יציאה</button>
              </>
            )}
          </div>
        </motion.div>
      )}
    </header>
  );
}
