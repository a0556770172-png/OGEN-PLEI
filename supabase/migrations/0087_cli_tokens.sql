-- ============================================================
-- עוגן פליי — חיבור כלי ההעלאה מהמחשב (public/cli/ogenplay.mjs)
-- המשתמש מאשר באתר (כשהוא מחובר, למשל עם Google) קוד שהכלי מציג, והכלי מקבל אסימון אישי
-- שמאפשר רק העלאת אפליקציות ועדכון גרסאות. נשמר רק גיבוב (hash) של האסימון.
-- ============================================================

create table if not exists public.api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  expires_at timestamptz not null
);
create index if not exists api_tokens_user_idx on public.api_tokens(user_id);

-- בקשות חיבור פתוחות (תקפות ל-10 דקות).
create table if not exists public.cli_auth_requests (
  id uuid primary key default gen_random_uuid(),
  device_hash text not null unique,
  user_code text not null unique,
  device_name text not null default '',
  status text not null default 'pending' check (status in ('pending','approved','denied')),
  user_id uuid references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists cli_auth_requests_expires_idx on public.cli_auth_requests(expires_at);

-- גישה רק דרך השרת.
alter table public.api_tokens enable row level security;
alter table public.cli_auth_requests enable row level security;
revoke all on public.api_tokens from anon, authenticated;
revoke all on public.cli_auth_requests from anon, authenticated;
