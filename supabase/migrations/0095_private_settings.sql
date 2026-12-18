-- הגדרות פרטיות של השרת (למשל מפתח ימות המשיח להתראות SMS) שהמנהל שומר מלוח הניהול,
-- במקום קובץ .env.local בשרת. RLS פעיל בלי שום policy = רק השרת (service role) קורא/כותב.
-- הערכים לעולם לא נשלחים לדפדפן (ה-API מחזיר רק "מוגדר/לא מוגדר" ומפתח מוסתר).
create table if not exists public.private_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);
alter table public.private_settings enable row level security;
revoke all on public.private_settings from anon, authenticated;
