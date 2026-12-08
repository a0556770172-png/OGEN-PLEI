-- ============================================================
-- עוגן פליי — התראה בפעמון לכל המשתמשים: מסלול PRO MAX זמין בתרומה חד-פעמית של 5$.
-- הלחיצה מובילה לעמוד /pro-max שמסביר את התהליך. בלי מייל.
-- ============================================================

insert into public.user_notifications (user_id, kind, title, body, url, email_status)
select p.id, 'site_update', n.title, n.body, n.url, 'skipped'
from public.profiles p
cross join (values
  ('מסלול PRO MAX זמין עכשיו ב-5$',
   'אפשר לקבל PRO MAX בתרומה חד-פעמית של 5$ לאתר. לחצו כדי לקרוא איך זה עובד.',
   '/pro-max')
) as n(title, body, url)
where coalesce(p.banned, false) = false
  and not exists (
    select 1 from public.user_notifications x where x.user_id = p.id and x.url = n.url and x.title = n.title
  );
