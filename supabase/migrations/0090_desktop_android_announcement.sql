-- ============================================================
-- עוגן פליי — התראה בפעמון לכל המשתמשים: עוגן פליי למחשב מתקינה אפליקציות אנדרואיד. בלי מייל.
-- ============================================================

insert into public.user_notifications (user_id, kind, title, body, url, email_status)
select p.id, 'site_update', n.title, n.body, n.url, 'skipped'
from public.profiles p
cross join (values
  ('חדש בעוגן פליי למחשב: אפליקציות אנדרואיד',
   'אפשר להתקין אפליקציות מהחנות ישר במחשב, בלחיצה אחת, ואפילו אוטומטית אחרי ההורדה.',
   '/apps/e0556770172/עוגן-פליי-למחשב')
) as n(title, body, url)
where coalesce(p.banned, false) = false
  and not exists (
    select 1 from public.user_notifications x where x.user_id = p.id and x.url = n.url and x.title = n.title
  );
