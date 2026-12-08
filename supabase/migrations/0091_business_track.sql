-- ============================================================
-- עוגן פליי — מסלול עסקי: אפליקציות בתשלום, חשבון עסקי, הזמנות וספר רווחים
-- ראו lib/payments/* ו-app/api/payments|kofi|business.
-- כללים (לפי ההחלטות של בעל האתר):
--   * חשבון עסקי נפתח רק ל-PRO MAX (מההורדות או מתרומת Ko-fi של 3$).
--   * מחיר נקבע ע"י המפתח לכל אפליקציה (באגורות, ₪).
--   * עמלת הסליקה מנוכה קודם; האתר מקבל 35% מהנטו, המפתח 65% ממנו.
--   * אפליקציה בתשלום שלא נמכרה 30 יום יורדת מהמדף (לא נמחקת) - זה נקבע בשאילתה, בלי עמודה.
-- ============================================================

-- ---------- שחרור המסלול ----------
-- כבוי = רק מנהל רואה את המסלול העסקי (תשלומים, מדף, חשבון עסקי, מחיר בהעלאה).
-- מנהל משחרר לכולם מכפתור בדף הניהול (components/SiteSettingsPanel.tsx).
alter table public.site_settings add column if not exists business_track_released boolean not null default false;

-- ---------- אפליקציה בתשלום ----------
-- price_agorot = null: אפליקציה חינמית (כמו עד היום).
alter table public.apps add column if not exists price_agorot integer
  check (price_agorot is null or price_agorot between 100 and 100000);
alter table public.apps add column if not exists last_sale_at timestamptz;
create index if not exists apps_paid_idx on public.apps (last_sale_at) where price_agorot is not null;

-- ---------- חשבון עסקי ----------
alter table public.profiles add column if not exists is_business boolean not null default false;
alter table public.profiles add column if not exists business_enabled_at timestamptz;

-- ---------- הזמנות (רכישת אפליקציה) ----------
-- סכומים נשמרים בזמן התשלום: הברוטו מהמחיר, עמלת הספק והחלוקה אחרי אישור התשלום.
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  app_id uuid not null references public.apps(id) on delete cascade,
  developer_id uuid not null references public.profiles(id),
  gross_agorot integer not null check (gross_agorot > 0),
  provider_fee_agorot integer check (provider_fee_agorot is null or provider_fee_agorot >= 0),
  site_share_agorot integer,
  developer_pool_agorot integer,
  status text not null default 'pending' check (status in ('pending','paid','failed','refunded')),
  provider text,
  provider_ref text unique,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists orders_buyer_app_idx on public.orders (buyer_id, app_id);
create index if not exists orders_app_idx on public.orders (app_id, status);

-- ---------- ספר רווחים של מפתחים ----------
-- כל שורה = תנועה בחשבון מפתח/שותף. sale חיובי, refund/payout שלילי.
create table if not exists public.earnings_ledger (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  kind text not null check (kind in ('sale','refund','payout')),
  amount_agorot integer not null,
  created_at timestamptz not null default now()
);
-- מניעת כפילות: אותה הזמנה לא תירשם פעמיים לאותו מפתח (גם אם ה-webhook מגיע פעמיים).
create unique index if not exists earnings_ledger_order_once_idx
  on public.earnings_ledger (order_id, profile_id, kind) where order_id is not null;
create index if not exists earnings_ledger_profile_idx on public.earnings_ledger (profile_id, created_at desc);

-- ---------- Ko-fi: קוד תרומה ל-PRO MAX ----------
-- המשתמש מקבל קוד חד-פעמי ומדביק אותו בהודעת התרומה. השרת מזהה את הקוד ב-webhook.
create table if not exists public.kofi_claims (
  code text primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
create index if not exists kofi_claims_profile_idx on public.kofi_claims (profile_id);

-- כל תרומה שהגיעה מ-Ko-fi נרשמת פעם אחת (המפתח הוא מזהה העסקה של Ko-fi, כך שכפילות נחסמת).
create table if not exists public.kofi_donations (
  kofi_transaction_id text primary key,
  claim_code text,
  profile_id uuid references public.profiles(id) on delete set null,
  amount text,
  currency text,
  from_name text,
  status text not null,
  received_at timestamptz not null default now()
);

-- ---------- RLS ----------
-- כל הכתיבה נעשית ע"י השרת (service role). משתמש רואה רק את ההזמנות/הרווחים/קוד שלו.
alter table public.orders enable row level security;
alter table public.earnings_ledger enable row level security;
alter table public.kofi_claims enable row level security;
alter table public.kofi_donations enable row level security;

drop policy if exists orders_select_own on public.orders;
create policy orders_select_own on public.orders for select
  using (auth.uid() = buyer_id or auth.uid() = developer_id);

drop policy if exists earnings_select_own on public.earnings_ledger;
create policy earnings_select_own on public.earnings_ledger for select
  using (auth.uid() = profile_id);

revoke all on public.orders, public.earnings_ledger, public.kofi_claims, public.kofi_donations from anon, authenticated;
grant select on public.orders, public.earnings_ledger to authenticated;
