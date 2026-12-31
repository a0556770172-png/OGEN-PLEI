-- עוגן פליי — נוסח ההתראה על פתיחת המסלול העסקי: מדגיש שהאתר נשאר חינמי. לא שולחת כלום.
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
         'חדש: אפשר גם להרוויח מאפליקציות בעוגן פליי',
         'פתחנו מסלול עסקי למפתחים שרוצים למכור. האתר נשאר חינמי ונוח בדיוק כמו תמיד, וזו רק תוספת. לחצו לכל הפרטים.',
         '/business', 'skipped'
  from public.profiles p
  where coalesce(p.banned, false) = false;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.announce_business_track() from public, anon, authenticated;
grant execute on function public.announce_business_track() to service_role;
