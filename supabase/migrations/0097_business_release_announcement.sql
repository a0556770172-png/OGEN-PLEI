-- ============================================================
-- עוגן פליי — כשהמנהל פותח את המסלול העסקי לכולם, כל המשתמשים מקבלים התראה בפעמון.
-- פעם אחת בלבד: הסתרה ופתיחה מחדש לא שולחות שוב. בלי מייל. המיגרציה עצמה לא שולחת כלום.
-- ============================================================

alter table public.site_settings add column if not exists business_track_announced_at timestamptz;

-- מחזירה כמה משתמשים קיבלו את ההתראה (0 = כבר נשלחה בעבר, או שהמסלול עדיין מוסתר).
create or replace function public.announce_business_track() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  update public.site_settings set business_track_announced_at = now()
  where id = true and business_track_released and business_track_announced_at is null;
  if not found then return 0; end if;

  insert into public.user_notifications (user_id, kind, title, body, url, email_status)
  select p.id, 'site_update',
         'חדש: אפשר למכור אפליקציות בעוגן פליי',
         'נפתח המסלול העסקי: מפתחים עם PRO MAX יכולים למכור אפליקציות ולהרוויח כסף. לחצו לכל הפרטים.',
         '/business', 'skipped'
  from public.profiles p
  where coalesce(p.banned, false) = false;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.announce_business_track() from public, anon, authenticated;
grant execute on function public.announce_business_track() to service_role;

notify pgrst, 'reload schema';
