"use client";
import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { User as UserIcon, ChevronDown } from "lucide-react";
import type { FollowUserRow } from "@/lib/follows";

// שורת הנתונים של הפרופיל. לחיצה על עוקבים/נעקבים פותחת את הרשימה.
export default function FollowLists({
  stats,
  followersCount,
  followingCount,
  followers,
  following
}: {
  stats: { label: string; value: number }[];
  followersCount: number;
  followingCount: number;
  followers: FollowUserRow[];
  following: FollowUserRow[];
}) {
  const [open, setOpen] = useState<"followers" | "following" | null>(null);

  const list = open === "followers" ? followers : open === "following" ? following : [];
  const total = open === "followers" ? followersCount : followingCount;

  const cell = "flex flex-1 basis-24 flex-col items-center gap-0.5 px-3 py-3.5";
  const number = "text-xl font-black text-white";
  const toggles = [
    { key: "followers" as const, label: "עוקבים", count: followersCount },
    { key: "following" as const, label: "נעקבים", count: followingCount }
  ];

  return (
    <div className="border-t border-border">
      <div className="flex flex-wrap">
        {stats.map((s) => (
          <div key={s.label} className={cell}>
            <span className={number}>{s.value.toLocaleString("he-IL")}</span>
            <span className="text-xs text-gray-400">{s.label}</span>
          </div>
        ))}
        {toggles.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setOpen(open === t.key ? null : t.key)}
            disabled={t.count === 0}
            aria-expanded={open === t.key}
            className={`${cell} transition enabled:hover:bg-surface2 ${open === t.key ? "bg-surface2" : ""}`}
          >
            <span className={number}>{t.count.toLocaleString("he-IL")}</span>
            <span className="inline-flex items-center gap-1 text-xs text-gray-400">
              {t.label}
              {t.count > 0 && <ChevronDown className={`h-3.5 w-3.5 transition ${open === t.key ? "rotate-180" : ""}`} />}
            </span>
          </button>
        ))}
      </div>

      {open && (
        <div className="grid max-h-80 grid-cols-1 gap-1 overflow-y-auto border-t border-border p-3 text-right sm:grid-cols-2 md:grid-cols-3">
          {list.map((u) => (
            <Link
              key={u.id}
              href={`/users/${u.id}`}
              className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition hover:bg-surface2"
            >
              <span className="relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface2 ring-1 ring-border">
                {u.avatarUrl ? (
                  <Image src={u.avatarUrl} alt={u.username} fill sizes="28px" loading="lazy" className="object-cover" />
                ) : (
                  <UserIcon className="h-3.5 w-3.5 text-primary-light" />
                )}
              </span>
              <span className="text-sm font-semibold text-gray-200">{u.username}</span>
            </Link>
          ))}
          {total > list.length && (
            <p className="px-2 py-1 text-xs text-gray-500">ועוד {(total - list.length).toLocaleString("he-IL")}…</p>
          )}
        </div>
      )}
    </div>
  );
}
