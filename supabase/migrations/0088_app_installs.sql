-- ============================================================
-- עוגן פליי — ספירת התקנות של האפליקציה והתוכנה הרשמיות.
-- כל מכשיר מדווח פעם ביום (app/api/app-install). נשמר רק מזהה אנונימי וגרסה.
-- ============================================================

create table if not exists public.app_installs (
  platform text not null check (platform in ('android','desktop')),
  install_id text not null,
  version_name text not null,
  version_code integer not null,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (platform, install_id)
);

-- גישה רק דרך השרת.
alter table public.app_installs enable row level security;
revoke all on public.app_installs from anon, authenticated;
grant all on public.app_installs to service_role;

create or replace function public.app_install_stats()
returns table (platform text, version_name text, total bigint, active_30 bigint, active_7 bigint, new_7 bigint)
language sql stable as $$
  select i.platform, i.version_name,
         count(*),
         count(*) filter (where i.last_seen > now() - interval '30 days'),
         count(*) filter (where i.last_seen > now() - interval '7 days'),
         count(*) filter (where i.first_seen > now() - interval '7 days')
  from public.app_installs i
  group by i.platform, i.version_name
$$;
revoke all on function public.app_install_stats() from public, anon, authenticated;
grant execute on function public.app_install_stats() to service_role;
