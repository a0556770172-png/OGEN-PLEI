-- ============================================================
-- עוגן פליי — אפליקציות שיתופיות (שני שותפים)
-- אפליקציה פרטית יכולה להיות בבעלות משותפת של שני משתמשים: developer_id הוא הבעלים
-- שהעלה אותה, ו-partner_id הוא השותף. המוניטין שהאפליקציה צוברת (העלאה, הורדות, לייקים)
-- מתחלק ביניהם שווה בשווה, ושניהם יכולים לערוך, להעלות גרסאות ולענות לתגובות.
-- null = אפליקציה רגילה (בעלים יחיד). אם השותף נמחק מהאתר - האפליקציה חוזרת להיות רגילה.
-- ============================================================
alter table public.apps add column if not exists partner_id uuid references public.profiles(id) on delete set null;
create index if not exists apps_partner_idx on public.apps (partner_id) where partner_id is not null;

-- השותף רואה את האפליקציה שלו (גם בזמן שהיא ממתינה לאישור) בדיוק כמו הבעלים.
drop policy if exists apps_select_partner on public.apps;
create policy apps_select_partner on public.apps for select using (partner_id = auth.uid());

-- למי נזקף כל לייק: בשיתופית הלייקים מתחלקים בין השותפים, ובביטול לייק צריך להוריד את
-- הנקודה דווקא ממי שקיבל אותה. null = לייק ישן (נזקף לבעלים הנוכחי, כמו קודם).
alter table public.app_likes add column if not exists credited_to uuid references public.profiles(id) on delete set null;
