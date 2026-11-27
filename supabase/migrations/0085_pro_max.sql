-- ============================================================
-- עוגן פליי — מסלול PRO MAX
-- שכבה מעל PRO: עד 100 אפליקציות, 300MB לקובץ, העלאה חודשית של עד 1GB, 15 צילומי מסך,
-- קדימות בבדיקה וסימון יהלום. ניתן אוטומטית ב-5000 הורדות מזכות מאפליקציות פרטיות
-- (ראו lib/proMax.ts), או ידנית ע"י מנהל.
-- ============================================================
alter table public.profiles add column if not exists is_pro_max boolean not null default false;
alter table public.profiles add column if not exists pro_max_status text not null default 'none'
  check (pro_max_status in ('none','earned','granted','revoked'));
alter table public.profiles add column if not exists pro_max_big_upload_used_at timestamptz;

-- אירועי הורדה נכתבים רק ע"י השרת (הספירה ל-PRO MAX נשענת עליהם).
drop policy if exists download_events_insert_own on public.download_events;

create index if not exists download_events_app_user_idx on public.download_events (app_id, user_id);

-- ספירת ההורדות המזכות של משתמש: רק אפליקציות פרטיות, רק הורדות של משתמשים אחרים שאינם
-- חסומים, עד p_cap הורדות לכל משתמש לכל אפליקציה. אפליקציה שיתופית מתחלקת בין השותפים
-- (העודף לבעלים).
create or replace function public.private_qualified_downloads(p_user uuid, p_cap integer default 2)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  with mine as (
    select id, developer_id, partner_id
    from public.apps
    where source = 'developer_upload' and (developer_id = p_user or partner_id = p_user)
  ),
  per_user as (
    select e.app_id, e.user_id, least(count(*), p_cap) as c
    from mine m
    join public.download_events e on e.app_id = m.id
    join public.profiles u on u.id = e.user_id and u.banned is not true
    where e.user_id <> m.developer_id and e.user_id is distinct from m.partner_id
    group by e.app_id, e.user_id
  ),
  per_app as (
    select app_id, sum(c)::integer as c from per_user group by app_id
  )
  select coalesce(sum(
    case
      when m.partner_id is null then a.c
      when m.developer_id = p_user then a.c - a.c / 2
      else a.c / 2
    end
  ), 0)::integer
  from mine m
  join per_app a on a.app_id = m.id;
$$;

revoke all on function public.private_qualified_downloads(uuid, integer) from public, anon, authenticated;
grant execute on function public.private_qualified_downloads(uuid, integer) to service_role;

-- מי שכבר עומד בסף ביום העדכון מקבל את המסלול מיד, עם התראה אישית.
with eligible as (
  select p.id
  from public.profiles p
  where p.is_pro_max = false
    and p.pro_max_status <> 'revoked'
    and exists (
      select 1 from public.apps a
      where a.source = 'developer_upload' and (a.developer_id = p.id or a.partner_id = p.id)
    )
    and public.private_qualified_downloads(p.id, 2) >= 5000
),
granted as (
  update public.profiles p
  set is_pro_max = true, pro_max_status = 'earned', is_pro = true, pro_status = 'approved'
  from eligible e
  where p.id = e.id
  returning p.id
)
insert into public.user_notifications (user_id, kind, title, body, url, email_status)
select id, 'pro_max', 'ברכות! קיבלת את מסלול PRO MAX',
       'יותר מקום, קדימות בבדיקה, העלאה חודשית של עד 1GB ועוד. לחצו לפרטים.', '/whats-new', 'skipped'
from granted;

-- הודעה חד-פעמית בפעמון לכל המשתמשים על העדכון (בלי מייל).
insert into public.user_notifications (user_id, kind, title, body, url, email_status)
select p.id, 'site_update', 'עדכון חדש באתר: מסלול PRO MAX',
       'מסלול חדש למפתחים עם יותר מקום ויתרונות נוספים. לחצו לקריאה.', '/whats-new', 'skipped'
from public.profiles p
where not exists (
  select 1 from public.user_notifications n
  where n.user_id = p.id and n.kind = 'site_update' and n.url = '/whats-new'
);

-- אם הצוות ערך את "חוקי האתר", מוסיפים להם את הסעיף על PRO MAX (בלי להקפיץ שוב את חלון האישור).
update public.site_settings
set site_rules_html = site_rules_html ||
  '<h2>מסלול PRO MAX</h2><p>חשבון PRO MAX: עד 100 אפליקציות/תוכנות פעילות, עד 300MB לקובץ, העלאה פרטית אחת של עד 1GB בכל 30 יום, עד 15 צילומי מסך, קדימות בבדיקה וסימון יהלום סגול, בנוסף לכל יתרונות ה-PRO. מקבלים אותו אוטומטית ב-5,000 הורדות מאפליקציות פרטיות. נספרות רק הורדות של משתמשים אחרים, עד 2 לכל משתמש בכל אפליקציה. באפליקציה שיתופית ההורדות מתחלקות בין השותפים.</p>'
where site_rules_html is not null and site_rules_html not like '%PRO MAX%';
