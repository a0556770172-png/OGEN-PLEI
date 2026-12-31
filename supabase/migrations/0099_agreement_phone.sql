-- עוגן פליי — מספר טלפון של המפתח, נמסר בחתימה על ההסכם העסקי. רק המנהל רואה אותו.
alter table public.business_agreements add column if not exists phone text;
notify pgrst, 'reload schema';
