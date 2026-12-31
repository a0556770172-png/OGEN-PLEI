-- ============================================================
-- עוגן פליי — אפליקציה בתשלום שלא נקנתה אפילו פעם אחת במשך חודש: המנהל מקבל התראה באתר
-- וב-SMS, ומחליט אם להקפיא. שום דבר לא מוקפא אוטומטית.
-- מוקפאת = לא בחנות ולא למכירה. מי שכבר קנה ממשיך להוריד.
-- ============================================================

alter table public.apps add column if not exists sales_frozen_at timestamptz;
-- מתי התחיל החודש הנוכחי. מתאפס כשהמסלול נפתח לכולם וכשהמנהל נותן חודש נוסף.
alter table public.apps add column if not exists sales_clock_at timestamptz;
-- מתי המנהל קיבל התראה באתר, ומתי יצא ה-SMS (null = עוד לא).
alter table public.apps add column if not exists sales_alerted_at timestamptz;
alter table public.apps add column if not exists sales_alert_sms_at timestamptz;

-- אפליקציה שאושרה (שוב) מקבלת לפחות שבוע למכור, גם אם החודש נגמר בזמן שהייתה בבדיקה.
create or replace function public.start_sales_clock() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.sales_clock_at := coalesce(greatest(new.sales_clock_at, now() - interval '23 days'), now());
  return new;
end $$;
drop trigger if exists apps_start_sales_clock on public.apps;
create trigger apps_start_sales_clock before update of status on public.apps
  for each row when (new.status = 'approved' and old.status is distinct from 'approved' and new.price_cents is not null)
  execute function public.start_sales_clock();

-- מסמנת אפליקציות שעבר עליהן חודש בלי קנייה, ומחזירה רק את החדשות (כדי להתריע פעם אחת).
create or replace function public.flag_unsold_apps(p_days integer)
returns table (app_id uuid, app_name text)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.paid_apps_released() then return; end if;

  -- נקנתה אחרי ההתראה: יורדת מהרשימה, והספירה מתחילה מהקנייה.
  update public.apps set sales_alerted_at = null, sales_alert_sms_at = null, sales_frozen_at = null
    where sales_alerted_at is not null and last_sale_at > sales_alerted_at;
  update public.apps set sales_clock_at = now()
    where price_cents is not null and status = 'approved' and sales_clock_at is null;

  return query
    update public.apps a set sales_alerted_at = now()
    where a.price_cents is not null and a.status = 'approved' and a.sales_alerted_at is null and a.sales_frozen_at is null
      and greatest(a.sales_clock_at, a.last_sale_at) < now() - make_interval(days => p_days)
    returning a.id, a.name::text;
end $$;

revoke all on function public.flag_unsold_apps(integer) from public, anon, authenticated;
grant execute on function public.flag_unsold_apps(integer) to service_role;

notify pgrst, 'reload schema';
