-- ביצועים: חיפוש משתמשים לפי שם (עמוד "משתמשים" - ILIKE '%...%' על username) היה סריקה מלאה
-- של טבלת המשתמשים בכל הקשה. אינדקס trigram (כמו זה של חיפוש האפליקציות במיגרציה 0080).
-- רק מבנה (DDL) - בלי שינוי בנתונים.
create extension if not exists pg_trgm;
create index if not exists profiles_username_trgm_idx on public.profiles using gin (username gin_trgm_ops);
-- רשימת "כל האפליקציות" בניהול ובעמוד הבית ממוינת לפי created_at
create index if not exists apps_status_created_idx on public.apps (status, created_at desc);
