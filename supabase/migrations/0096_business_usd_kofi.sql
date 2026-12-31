-- ============================================================
-- עוגן פליי — מסלול עסקי, גרסה 2:
--   * מחירים בדולרים (סנטים) במקום שקלים, תשלום דרך Ko-fi עם קוד.
--   * האתר לוקח 15% מהמחיר המלא; עמלות התשלום על המפתח.
--   * שלוש דרכי מסירה: קובץ נעול / מפתח הפעלה חד-פעמי / יצירת קשר עם המפתח.
--   * הסכם חתום, פרטי תשלום למפתח, בדיקת AI לאפליקציות בתשלום, דוח SMS יומי.
-- ============================================================

-- בזמן ההרצה הראשונה המסלול נשאר גלוי למנהל בלבד. שחרור - מכפתור בלוח הניהול.
update public.site_settings set business_track_released = false where id = true;

-- ---------- שקלים -> דולרים ----------
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'apps' and column_name = 'price_agorot') then
    alter table public.apps rename column price_agorot to price_cents;
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'orders' and column_name = 'gross_agorot') then
    alter table public.orders rename column gross_agorot to gross_cents;
    alter table public.orders rename column provider_fee_agorot to fee_cents;
    alter table public.orders rename column site_share_agorot to site_share_cents;
    alter table public.orders rename column developer_pool_agorot to developer_pool_cents;
    alter table public.earnings_ledger rename column amount_agorot to amount_cents;
  end if;
end $$;

alter table public.apps drop constraint if exists apps_price_agorot_check;
alter table public.apps drop constraint if exists apps_price_cents_check;
update public.apps set price_cents = least(50000, greatest(200, price_cents)) where price_cents is not null;
alter table public.apps add constraint apps_price_cents_check check (price_cents is null or price_cents between 200 and 50000);

-- ---------- אפליקציה ----------
alter table public.apps add column if not exists delivery_type text not null default 'file';
alter table public.apps drop constraint if exists apps_delivery_type_check;
alter table public.apps add constraint apps_delivery_type_check check (delivery_type in ('file','key','contact'));
-- מתי נשלחה (שוב) לבדיקה - ממנו נספרת השעה עד לבדיקת ה-AI.
alter table public.apps add column if not exists submitted_at timestamptz;
update public.apps set submitted_at = created_at where submitted_at is null;
alter table public.apps alter column submitted_at set default now();
alter table public.apps alter column submitted_at set not null;
alter table public.apps add column if not exists ai_claimed_at timestamptz;
alter table public.apps add column if not exists ai_attempts integer not null default 0;
-- אפליקציה שנדחתה פעם לא תאושר יותר אוטומטית ע"י AI.
alter table public.apps add column if not exists was_rejected boolean not null default false;

-- פרטים שאסור שיהיו ציבוריים (apps מאושרות קריאות לכולם) - טבלה נפרדת.
create table if not exists public.app_secrets (
  app_id uuid primary key references public.apps(id) on delete cascade,
  contact text,
  instructions text,
  updated_at timestamptz not null default now()
);

create table if not exists public.app_ai_reviews (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.apps(id) on delete cascade,
  decision text not null check (decision in ('approve','reject','hold')),
  reason text,
  model text,
  created_at timestamptz not null default now()
);
create index if not exists app_ai_reviews_app_idx on public.app_ai_reviews (app_id, created_at desc);

-- ---------- הזמנות ----------
alter table public.orders add column if not exists pay_code text;
alter table public.orders add column if not exists expires_at timestamptz;
alter table public.orders add column if not exists paid_cents integer;
create unique index if not exists orders_pay_code_idx on public.orders (pay_code) where pay_code is not null;
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check check (status in ('pending','underpaid','paid','failed','refunded'));
-- רשומות כספיות לא נמחקות יחד עם אפליקציה או עם חשבון הקונה.
alter table public.orders drop constraint if exists orders_app_id_fkey;
alter table public.orders add constraint orders_app_id_fkey foreign key (app_id) references public.apps(id) on delete restrict;
alter table public.orders alter column buyer_id drop not null;
alter table public.orders drop constraint if exists orders_buyer_id_fkey;
alter table public.orders add constraint orders_buyer_id_fkey foreign key (buyer_id) references public.profiles(id) on delete set null;
-- כל הגישה להזמנות עוברת דרך השרת (כדי שמפתח לא יראה קודי תשלום של קונים).
revoke all on public.orders from anon, authenticated;

-- ---------- ספר רווחים ----------
alter table public.earnings_ledger drop constraint if exists earnings_ledger_kind_check;
alter table public.earnings_ledger add constraint earnings_ledger_kind_check check (kind in ('sale','refund','payout','fee_adjust'));
drop index if exists public.earnings_ledger_order_once_idx;
create unique index if not exists earnings_ledger_order_once_idx
  on public.earnings_ledger (order_id, profile_id, kind) where order_id is not null and kind in ('sale','refund');

-- ---------- מפתחות הפעלה ----------
create table if not exists public.license_keys (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.apps(id) on delete cascade,
  key_value text not null,
  order_id uuid unique references public.orders(id) on delete set null,
  assigned_at timestamptz,
  created_at timestamptz not null default now(),
  unique (app_id, key_value)
);
create index if not exists license_keys_free_idx on public.license_keys (app_id, created_at) where assigned_at is null;

-- ---------- פרטי תשלום למפתח ----------
create table if not exists public.business_accounts (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  paypal_email text not null,
  payout_method text not null default 'paypal' check (payout_method in ('paypal','bank')),
  updated_at timestamptz not null default now()
);

-- ---------- הסכם חתום ----------
-- נשמר גם אם המשתמש נמחק, עם הנוסח המלא שעליו חתם.
create table if not exists public.business_agreements (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete set null,
  username text not null,
  version integer not null,
  full_name text not null,
  signature_png text not null,
  accepted_clauses jsonb not null,
  agreement_text text not null,
  ip text,
  user_agent text,
  signed_at timestamptz not null default now()
);
create index if not exists business_agreements_profile_idx on public.business_agreements (profile_id, version);

-- ---------- דוח SMS יומי ----------
create table if not exists public.daily_reports (
  day date primary key,
  sent_at timestamptz not null default now(),
  message text
);

-- ---------- תרומות/תשלומים שהגיעו ----------
alter table public.kofi_donations add column if not exists order_id uuid references public.orders(id) on delete set null;

-- ---------- פנייה עסקית לפיקוח: מטופלת לפני שאר הפניות ----------
alter table public.tickets add column if not exists is_business boolean not null default false;

-- ---------- RLS: הכל דרך השרת בלבד ----------
alter table public.app_secrets enable row level security;
alter table public.app_ai_reviews enable row level security;
alter table public.license_keys enable row level security;
alter table public.business_accounts enable row level security;
alter table public.business_agreements enable row level security;
alter table public.daily_reports enable row level security;
revoke all on public.app_secrets, public.app_ai_reviews, public.license_keys,
  public.business_accounts, public.business_agreements, public.daily_reports from anon, authenticated;
grant all on public.app_secrets, public.app_ai_reviews, public.license_keys,
  public.business_accounts, public.business_agreements, public.daily_reports to service_role;

-- ---------- פעולות אטומיות ----------

-- סגירת הזמנה ששולמה + רישום הרווחים, בטרנזקציה אחת. קריאה חוזרת לא עושה כלום.
create or replace function public.settle_order(
  p_order uuid, p_paid integer, p_fee integer, p_site integer,
  p_developer integer, p_partner integer, p_partner_id uuid, p_ref text
) returns text language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then return 'missing'; end if;
  if o.status not in ('pending','underpaid') then return 'already'; end if;
  -- אותו קונה שילם על אותה אפליקציה בשתי הזמנות: השנייה היא תשלום כפול ולא מכירה.
  if o.buyer_id is not null then
    perform pg_advisory_xact_lock(hashtext('buy:' || o.buyer_id::text || o.app_id::text));
    if exists (select 1 from public.orders where buyer_id = o.buyer_id and app_id = o.app_id and status = 'paid') then
      return 'already';
    end if;
  end if;
  update public.orders set status = 'paid', paid_at = now(), provider_ref = p_ref, paid_cents = p_paid,
    gross_cents = p_paid, fee_cents = p_fee, site_share_cents = p_site,
    developer_pool_cents = p_developer + p_partner
    where id = p_order;
  insert into public.earnings_ledger (profile_id, order_id, kind, amount_cents)
    values (o.developer_id, p_order, 'sale', p_developer);
  if p_partner_id is not null and p_partner > 0 then
    insert into public.earnings_ledger (profile_id, order_id, kind, amount_cents)
      values (p_partner_id, p_order, 'sale', p_partner);
  end if;
  update public.apps set last_sale_at = now() where id = o.app_id;
  return 'paid';
end $$;

-- החזר: מבטל את כל מה שנזקף להזמנה (כולל תיקוני עמלה).
create or replace function public.refund_order(p_order uuid) returns text
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then return 'missing'; end if;
  if o.status <> 'paid' then return 'already'; end if;
  update public.orders set status = 'refunded' where id = p_order;
  insert into public.earnings_ledger (profile_id, order_id, kind, amount_cents)
    select profile_id, p_order, 'refund', -sum(amount_cents)::integer
    from public.earnings_ledger where order_id = p_order and kind in ('sale','fee_adjust')
    group by profile_id;
  return 'refunded';
end $$;

-- תיקון עמלת התשלום לפי הסכום האמיתי שירד בפייפל.
create or replace function public.adjust_order_fee(p_order uuid, p_fee integer) returns text
language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; delta integer;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then return 'missing'; end if;
  if o.status <> 'paid' then return 'already'; end if;
  if p_fee < 0 or p_fee > o.gross_cents - coalesce(o.site_share_cents, 0) then return 'bad_fee'; end if;
  delta := coalesce(o.fee_cents, 0) - p_fee;
  if delta = 0 then return 'ok'; end if;
  insert into public.earnings_ledger (profile_id, order_id, kind, amount_cents)
    values (o.developer_id, p_order, 'fee_adjust', delta);
  update public.orders set fee_cents = p_fee, developer_pool_cents = coalesce(developer_pool_cents, 0) + delta where id = p_order;
  return 'ok';
end $$;

-- רישום העברה למפתח. p_expected - הסכום שהמנהל ראה; אם היתרה השתנתה בינתיים לא רושמים.
create or replace function public.record_payout(p_profile uuid, p_expected integer) returns text
language plpgsql security definer set search_path = public as $$
declare bal integer;
begin
  perform pg_advisory_xact_lock(hashtext('payout:' || p_profile::text));
  select coalesce(sum(amount_cents), 0) into bal from public.earnings_ledger where profile_id = p_profile;
  if bal <= 0 then return 'empty'; end if;
  if bal <> p_expected then return 'changed'; end if;
  insert into public.earnings_ledger (profile_id, kind, amount_cents) values (p_profile, 'payout', -bal);
  return 'ok';
end $$;

-- שיוך מפתח הפעלה להזמנה ששולמה. אותה הזמנה תקבל תמיד את אותו מפתח.
create or replace function public.assign_license_key(p_order uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_app uuid; v_key text;
begin
  select app_id into v_app from public.orders where id = p_order and status = 'paid' for update;
  if v_app is null then return null; end if;
  select key_value into v_key from public.license_keys where order_id = p_order;
  if v_key is not null then return v_key; end if;
  update public.license_keys set order_id = p_order, assigned_at = now()
    where id = (select id from public.license_keys where app_id = v_app and assigned_at is null
                order by created_at, id limit 1 for update skip locked)
    returning key_value into v_key;
  return v_key;
end $$;

revoke all on function public.settle_order(uuid,integer,integer,integer,integer,integer,uuid,text) from public, anon, authenticated;
revoke all on function public.refund_order(uuid) from public, anon, authenticated;
revoke all on function public.adjust_order_fee(uuid,integer) from public, anon, authenticated;
revoke all on function public.record_payout(uuid,integer) from public, anon, authenticated;
revoke all on function public.assign_license_key(uuid) from public, anon, authenticated;
grant execute on function public.settle_order(uuid,integer,integer,integer,integer,integer,uuid,text) to service_role;
grant execute on function public.refund_order(uuid) to service_role;
grant execute on function public.adjust_order_fee(uuid,integer) to service_role;
grant execute on function public.record_payout(uuid,integer) to service_role;
grant execute on function public.assign_license_key(uuid) to service_role;

-- ---------- מי רואה אפליקציות בתשלום ----------
-- עד השחרור: רק המנהל והבעלים. קונה ששילם רואה את מה שקנה גם אם האפליקציה הוסרה בינתיים.
create or replace function public.paid_apps_released() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce((select business_track_released from public.site_settings where id = true), false) $$;
create or replace function public.has_bought(p_app uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.orders where app_id = p_app and buyer_id = auth.uid() and status = 'paid') $$;
grant execute on function public.paid_apps_released(), public.has_bought(uuid) to anon, authenticated, service_role;

drop policy if exists apps_select_public on public.apps;
create policy apps_select_public on public.apps for select
  using (status = 'approved' and (price_cents is null or (select public.paid_apps_released())));
drop policy if exists apps_select_buyer on public.apps;
create policy apps_select_buyer on public.apps for select
  using (price_cents is not null and public.has_bought(id));

notify pgrst, 'reload schema';
