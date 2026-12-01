-- ============================================================
-- עוגן פליי — לבקשת בעל האתר (1.12.2026):
-- 1. שינוי שם המשתמש של חשבון המנהל (בלוח הניהול אי אפשר לשנות את החשבון של עצמך).
-- 2. התראה בפעמון לכל המשתמשים על האפליקציה ועל התוכנה למחשב. בלי מייל.
-- ============================================================

update public.profiles
set username = 'הישבשר המלומד'
where username = 'e0556770172'
  and role = 'admin'
  and not exists (select 1 from public.profiles other where other.username = 'הישבשר המלומד');

insert into public.user_notifications (user_id, kind, title, body, url, email_status)
select p.id, 'site_update', n.title, n.body, n.url, 'skipped'
from public.profiles p
cross join (values
  ('שווה להוריד: אפליקציית עוגן פליי',
   'נוח וטוב: כל החנות בטלפון, עם התראות ועדכונים אוטומטיים.',
   '/apps/com.ogenplay.app'),
  ('שווה להוריד: עוגן פליי למחשב',
   'נוח וטוב: כל החנות במחשב, עם התראות ועדכונים אוטומטיים.',
   '/apps/e0556770172/עוגן-פליי-למחשב')
) as n(title, body, url)
where coalesce(p.banned, false) = false
  and not exists (
    select 1 from public.user_notifications x where x.user_id = p.id and x.url = n.url and x.title = n.title
  );
