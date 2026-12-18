-- התראות חריגים מצוות הפיקוח למנהל: חבר צוות כותב מה הבעיה, ההתראה נשמרת כאן ונשלחת
-- מיד ב-SMS לטלפון של המנהל דרך ימות המשיח (lib/yemotSms.ts). השמירה כאן היא גם גיבוי:
-- גם אם ה-SMS נכשל (אין יחידות/אין חיבור) - ההתראה מופיעה בלוח המנהל.
create table if not exists public.staff_alerts (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  category text not null default 'other' check (category in ('site_down', 'bug', 'abuse', 'content', 'security', 'other')),
  urgency text not null default 'normal' check (urgency in ('normal', 'high', 'critical')),
  message text not null check (char_length(message) between 3 and 1000),
  sms_text text,
  sms_status text not null default 'pending' check (sms_status in ('pending', 'sent', 'failed', 'skipped')),
  sms_error text,
  sms_units numeric,
  handled_at timestamptz,
  handled_by uuid references public.profiles(id),
  admin_note text,
  created_at timestamptz not null default now()
);
create index if not exists staff_alerts_created_idx on public.staff_alerts (created_at desc);
create index if not exists staff_alerts_sender_idx on public.staff_alerts (sender_id, created_at desc);

-- גישה רק דרך השרת (service role). צוות יכול לקרוא, אף אחד לא כותב ישירות מהדפדפן.
alter table public.staff_alerts enable row level security;
drop policy if exists staff_alerts_select_staff on public.staff_alerts;
create policy staff_alerts_select_staff on public.staff_alerts for select using (public.is_staff());
