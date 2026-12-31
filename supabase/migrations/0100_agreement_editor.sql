-- ============================================================
-- עוגן פליי — עריכת ההסכם העסקי מלוח המנהל. כל שמירה היא גרסה חדשה; גרסאות ישנות נשארות.
-- כל עוד אין שורות, בתוקף הנוסח שבקוד (lib/business/agreement.ts).
-- requires_resign: מי שחתם על גרסה ישנה יותר צריך לחתום מחדש.
-- ============================================================
create table if not exists public.business_agreement_versions (
  version integer primary key,
  clauses jsonb not null check (jsonb_typeof(clauses) = 'array' and jsonb_array_length(clauses) > 0),
  requires_resign boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.business_agreement_versions enable row level security;
revoke all on public.business_agreement_versions from anon, authenticated;
grant all on public.business_agreement_versions to service_role;

notify pgrst, 'reload schema';
