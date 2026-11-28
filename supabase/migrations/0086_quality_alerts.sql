-- ============================================================
-- עוגן פליי — "רק אפליקציות חדשות שהוכיחו את עצמן"
-- משתמש בוחר סף (דירוג ממוצע ו/או מספר הורדות), ומקבל התראה על אפליקציה חדשה רק כשהיא
-- עוברת אחד מהספים שבחר - פעם אחת לכל אפליקציה. ראו lib/qualityAlerts.ts.
-- ============================================================

create table if not exists public.quality_alerts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  min_rating numeric(2,1) check (min_rating between 1 and 5),
  min_downloads integer check (min_downloads between 1 and 1000000),
  -- "אפליקציה חדשה" = כזו שהועלתה אחרי שהמעקב הופעל. עדכון הספים לא מאפס את התאריך.
  created_at timestamptz not null default now(),
  check (min_rating is not null or min_downloads is not null)
);

-- מי כבר קיבל התראה על איזו אפליקציה, כדי שלא תישלח פעמיים.
create table if not exists public.quality_alerts_sent (
  user_id uuid not null references public.profiles(id) on delete cascade,
  app_id uuid not null references public.apps(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, app_id)
);
create index if not exists quality_alerts_sent_app_idx on public.quality_alerts_sent(app_id);

-- קריאה וכתיבה רק דרך השרת.
alter table public.quality_alerts enable row level security;
alter table public.quality_alerts_sent enable row level security;

-- מסמן ומחזיר (בפעולה אטומית אחת) את מי שהאפליקציה עברה עכשיו את הסף שלו. שתי הורדות
-- בו-זמנית לא ישלחו התראה כפולה. דירוג נחשב רק מ-p_min_ratings מדרגים ומעלה, כדי שדירוג
-- בודד של 5 כוכבים לא יספיק.
create or replace function public.claim_quality_alerts(p_app_id uuid, p_min_ratings integer default 3)
returns setof uuid
language sql
security definer
set search_path = public
as $$
  with a as (
    select id, developer_id, partner_id, downloads_count, created_at
    from public.apps
    where id = p_app_id and status = 'approved'
  ),
  r as (
    select count(*)::integer as n, avg(rating) as average
    from public.app_reviews
    where app_id = p_app_id
  )
  insert into public.quality_alerts_sent (user_id, app_id)
  select q.user_id, a.id
  from a
  cross join r
  join public.quality_alerts q on a.created_at >= q.created_at
  where q.user_id is distinct from a.developer_id
    and q.user_id is distinct from a.partner_id
    and (
      (q.min_downloads is not null and a.downloads_count >= q.min_downloads)
      or (q.min_rating is not null and r.n >= p_min_ratings and r.average >= q.min_rating)
    )
  on conflict do nothing
  returning user_id;
$$;

revoke all on function public.claim_quality_alerts(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_quality_alerts(uuid, integer) to service_role;
