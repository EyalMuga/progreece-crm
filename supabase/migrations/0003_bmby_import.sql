-- ייבוא חד-פעמי מ-Bmby (דצמבר 2026).
-- סקריפט בדפדפן (בלשונית Bmby מחוברת) קורא את רשימת המתעניינים ואת ההערות/משימות/פגישות/לידים של כל מתעניין,
-- ושולח אותם לטבלת ביניים עם מפתח חד-פעמי. הפונקציות bmby_apply_clients / bmby_apply_activities ממפות לטבלאות ה-CRM
-- (legacy_id = מזהה Bmby, כך שאפשר להריץ שוב בלי כפילויות). את הפונקציות האלה אפשר למחוק אחרי שהייבוא הסתיים.

create table if not exists import_keys (
  key_hash text primary key,
  account_id uuid not null references accounts(id),
  expires_at timestamptz not null
);
create table if not exists import_staging (
  id bigserial primary key,
  account_id uuid not null references accounts(id),
  kind text not null,            -- client / activity / act_done
  row jsonb not null,
  created_at timestamptz not null default now()
);
alter table import_keys enable row level security;
alter table import_staging enable row level security;
revoke all on import_keys, import_staging from anon, authenticated;
create index if not exists import_staging_kind on import_staging(account_id, kind, ((row->>'bmby_id')));

create unique index if not exists leads_legacy on leads(account_id, legacy_id) where legacy_id is not null;
create unique index if not exists activities_legacy on activities(account_id, legacy_id) where legacy_id is not null;

create or replace function import_stage(p_key text, p_kind text, p_rows jsonb) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare v_acc uuid; n int; v jsonb := p_rows;
begin
  select account_id into v_acc from import_keys where key_hash = encode(sha256(p_key::bytea), 'hex') and expires_at > now();
  if v_acc is null then raise exception 'invalid key' using errcode = '28000'; end if;
  if jsonb_typeof(v) = 'string' then v := (v #>> '{}')::jsonb; end if;
  if jsonb_typeof(v) <> 'array' then raise exception 'rows must be an array, got %', jsonb_typeof(v); end if;
  if jsonb_array_length(v) > 2000 then raise exception 'too many rows'; end if;
  insert into import_staging(account_id, kind, row) select v_acc, left(p_kind, 40), r from jsonb_array_elements(v) r;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function import_stage(text, text, jsonb) from public, authenticated;
grant execute on function import_stage(text, text, jsonb) to anon;

create or replace function import_pending(p_key text) returns text[]
language plpgsql security definer set search_path = public, extensions as $$
declare v_acc uuid;
begin
  select account_id into v_acc from import_keys where key_hash = encode(sha256(p_key::bytea), 'hex') and expires_at > now();
  if v_acc is null then raise exception 'invalid key' using errcode = '28000'; end if;
  return array(select distinct c.row->>'bmby_id' from import_staging c
     where c.account_id = v_acc and c.kind = 'client'
       and not exists (select 1 from import_staging d where d.account_id = v_acc and d.kind = 'act_done' and d.row->>'bmby_id' = c.row->>'bmby_id'));
end $$;
revoke execute on function import_pending(text) from public, authenticated;
grant execute on function import_pending(text) to anon;

-- bmby_ts, bmby_user, bmby_apply_clients, bmby_apply_activities: ראו בבסיס הנתונים (חד-פעמי).
