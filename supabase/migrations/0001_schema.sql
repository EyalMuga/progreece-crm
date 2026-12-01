-- CRM לנדל"ן — סכמת בסיס (שלב 1 + ליבת שלב 2)
-- Postgres 15+ / Supabase. כל הטבלאות: id, account_id, created_at, updated_at, created_by, deleted_at.

create extension if not exists pg_trgm;

-- ───────────────────────── חשבונות ומשתמשים ─────────────────────────
create table accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  logo_url text,
  locale text not null default 'he',
  timezone text not null default 'Asia/Jerusalem',
  business_hours jsonb not null default '{"days":[0,1,2,3,4],"from":"09:00","to":"18:00"}',
  default_country_code text not null default '972',
  auto_assign boolean not null default true,   -- סבב נציגים לליד בלי איש מכירות
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table users (
  id uuid primary key references auth.users(id) on delete cascade,
  account_id uuid not null references accounts(id),
  full_name text not null,
  email text not null,
  phone text,
  role text not null default 'rep' check (role in ('admin','manager','rep','callcenter')),
  team text,
  avatar_url text,
  color text not null default '#2563eb',
  extension text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on users(account_id);

-- פונקציות עזר להרשאות (security definer כדי לא ליפול לרקורסיה ב-RLS)
create or replace function current_account_id() returns uuid
language sql stable security definer set search_path = public as
$$ select account_id from users where id = auth.uid() and is_active and deleted_at is null $$;

create or replace function current_user_role() returns text
language sql stable security definer set search_path = public as
$$ select role from users where id = auth.uid() and is_active and deleted_at is null $$;

create or replace function is_manager() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(current_user_role() in ('admin','manager'), false) $$;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(current_user_role() = 'admin', false) $$;

-- נרמול טלפון ל-E.164 (ברירת מחדל: ישראל)
create or replace function normalize_phone(p text, cc text default '972') returns text
language plpgsql immutable as $$
declare d text;
begin
  if p is null then return null; end if;
  d := regexp_replace(p, '[^0-9+]', '', 'g');
  if d = '' then return null; end if;
  if left(d,1) = '+' then return '+' || regexp_replace(d, '[^0-9]', '', 'g'); end if;
  if left(d,2) = '00' then return '+' || substr(d,3); end if;
  if left(d, length(cc)) = cc and length(d) > 10 then return '+' || d; end if;
  if left(d,1) = '0' then return '+' || cc || substr(d,2); end if;
  return '+' || cc || d;
end $$;

-- ───────────────────────── טבלאות הגדרה ─────────────────────────
create table contact_statuses (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  name text not null,
  color text not null default '#64748b',
  sort_order int not null default 0,
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);

create table pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  name text not null,
  color text not null default '#64748b',
  icon text,
  sort_order int not null default 0,
  kind text not null default 'open' check (kind in ('open','won','lost')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);

create table media_sources (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  name text not null,
  channel text,
  monthly_cost numeric(12,2),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);

create table custom_field_defs (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  entity text not null check (entity in ('contact','lead','activity','opportunity','unit')),
  key text not null,
  label text not null,
  field_type text not null check (field_type in ('text','number','date','select','multiselect','checkbox')),
  options jsonb not null default '[]',
  is_required boolean not null default false,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz,
  unique (account_id, entity, key)
);

create table sms_templates (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  name text not null,
  body text not null,
  channel text not null default 'sms' check (channel in ('sms','whatsapp','email')),
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);

-- ───────────────────────── פרויקטים ומלאי ─────────────────────────
create table projects (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  name text not null,
  city text,
  address text,
  website text,
  status text not null default 'active',
  description text,
  legacy_id text,
  -- קליטת לידים לפרויקט: account = לפי כללי החברה, fixed = איש מכירות קבוע, rotation = סבב בצוות הפרויקט, pool = נשאר לא משויך לצוות
  lead_mode text not null default 'account' check (lead_mode in ('account','fixed','rotation','pool')),
  lead_rep_id uuid,
  team_ids uuid[] not null default '{}',
  separate_leads boolean not null default false,  -- לידים של הפרויקט גלויים רק לצוות שלו ולמנהלים
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);

create table units (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  project_id uuid not null references projects(id),
  building text,
  floor int,
  unit_number text not null,
  unit_type text,
  sqm numeric(8,2),
  balcony_sqm numeric(8,2),
  rooms numeric(3,1),
  list_price numeric(14,2),
  currency text not null default 'EUR',
  status text not null default 'available' check (status in ('available','reserved','sold')),
  plan_url text,
  sku text,
  custom jsonb not null default '{}',
  legacy_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);
create index on units(project_id);

-- ───────────────────────── מתעניינים ─────────────────────────
create table contacts (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  first_name text,
  last_name text,
  full_name text generated always as (btrim(coalesce(first_name,'') || ' ' || coalesce(last_name,''))) stored,
  company text,
  phone text,
  phone_e164 text,
  phone2 text,
  phone_work text,
  email text,
  address text,
  mailing_address text,
  country text,
  region text,
  city text,
  neighborhood text,
  zip text,
  party_type text check (party_type in ('buyer','seller')),
  status_id uuid references contact_statuses(id),
  owner_id uuid references users(id),          -- "בטיפול של" / איש מכירות
  is_public boolean not null default false,     -- כמו UserPublic ב-Bmby
  registered_at timestamptz not null default now(),
  not_relevant boolean not null default false,
  notes text,
  objections text,
  property_need text,
  influencer text,
  waiting_for_project_id uuid references projects(id),
  consent_whatsapp boolean not null default false,
  consent_sms boolean not null default false,
  consent_email boolean not null default false,
  is_blocked boolean not null default false,
  avatar_url text,
  custom jsonb not null default '{}',
  legacy_id text,
  last_activity_at timestamptz,
  ai_summary text,
  ai_next_step text,
  ai_summary_at timestamptz,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);
create index contacts_account_created on contacts(account_id, created_at desc);
create index contacts_owner on contacts(owner_id);
create index contacts_status on contacts(status_id);
create index contacts_phone on contacts(account_id, phone_e164);
create index contacts_email on contacts(account_id, lower(email));
create index contacts_name_trgm on contacts using gin (full_name gin_trgm_ops);
create index contacts_phone_trgm on contacts using gin (phone_e164 gin_trgm_ops);
create index contacts_email_trgm on contacts using gin (email gin_trgm_ops);
create unique index contacts_legacy on contacts(account_id, legacy_id) where legacy_id is not null;

create table contact_persons (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  contact_id uuid not null references contacts(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  relation text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);
create index on contact_persons(contact_id);

-- ───────────────────────── ממשקים ולידים ─────────────────────────
create table interfaces (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  name text not null,
  kind text not null default 'api' check (kind in ('form','api','webhook')),
  default_media_id uuid references media_sources(id),
  default_rep_id uuid references users(id),
  project_id uuid references projects(id),
  landing_url text,
  key_hash text,
  key_prefix text,
  is_active boolean not null default true,
  last_lead_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);

create table leads (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  contact_id uuid not null references contacts(id) on delete cascade,
  project_id uuid references projects(id),
  unit_id uuid references units(id),
  media_id uuid references media_sources(id),
  interface_id uuid references interfaces(id),
  campaign text, ad_group text, ad text,
  utm_source text, utm_medium text, utm_campaign text, utm_content text, utm_term text,
  gclid text, fbclid text, fbc text,
  campaign_id text, adgroup_id text, ad_id text,
  device text,
  city text,
  content text,
  status text not null default 'new' check (status in ('new','handled','not_relevant')),
  stage_id uuid references pipeline_stages(id),
  rep_id uuid references users(id),
  handled_at timestamptz,
  first_action_at timestamptz,
  response_seconds int generated always as (extract(epoch from (first_action_at - created_at))::int) stored,
  is_returning boolean not null default false,
  direction text not null default 'inbound' check (direction in ('inbound','outbound')),
  idempotency_key text,
  custom jsonb not null default '{}',
  legacy_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);
create index leads_account_created on leads(account_id, created_at desc);
create index leads_contact on leads(contact_id);
create index leads_rep on leads(rep_id, status);
create index leads_status on leads(account_id, status, created_at desc);
create unique index leads_idem on leads(account_id, idempotency_key) where idempotency_key is not null;

-- ───────────────────────── ציר זמן: משימות / פגישות / הערות ─────────────────────────
create table activities (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  contact_id uuid references contacts(id) on delete cascade,
  lead_id uuid references leads(id) on delete set null,
  kind text not null check (kind in ('task','meeting','note','call','email','service','lead','sms','whatsapp')),
  subject text,
  body text,
  start_at timestamptz,
  end_at timestamptz,
  all_day boolean not null default false,
  location text,
  owner_id uuid references users(id),            -- משתתף ראשי
  participants uuid[] not null default '{}',
  reminder_minutes int,
  auto_sms boolean not null default false,
  is_private boolean not null default false,
  is_pinned boolean not null default false,
  status text not null default 'open' check (status in ('open','done','cancelled')),
  priority text not null default 'normal' check (priority in ('low','normal','high')),
  file_url text,
  unit_id uuid references units(id),
  media_id uuid references media_sources(id),
  rrule text,
  google_event_id text,
  completed_at timestamptz,
  custom jsonb not null default '{}',
  legacy_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);
create index activities_contact on activities(contact_id, created_at desc);
create index activities_owner on activities(owner_id, status, start_at);
create index activities_calendar on activities(account_id, start_at) where start_at is not null;

-- ───────────────────────── מכירות ותקשורת (מבנה בלבד; מסכים בשלבים 3–6) ─────────────────────────
create table opportunities (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  contact_id uuid not null references contacts(id) on delete cascade,
  project_id uuid references projects(id),
  unit_id uuid references units(id),
  stage_id uuid references pipeline_stages(id),
  owner_id uuid references users(id),
  price numeric(14,2),
  discount numeric(14,2),
  currency text not null default 'EUR',
  status text not null default 'open' check (status in ('open','won','lost','cancelled')),
  expected_close date,
  closed_at timestamptz,
  lost_reason text,
  custom jsonb not null default '{}',
  legacy_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);
create index on opportunities(contact_id);
create index on opportunities(account_id, status);

create table messages (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  contact_id uuid not null references contacts(id) on delete cascade,
  channel text not null check (channel in ('whatsapp','sms','email')),
  direction text not null check (direction in ('in','out')),
  body text,
  media_url text,
  delivery_status text,
  sender_kind text not null default 'user' check (sender_kind in ('user','bot','system','contact')),
  sender_id uuid references users(id),
  external_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);
create index on messages(contact_id, created_at desc);

create table calls (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  contact_id uuid references contacts(id) on delete cascade,
  user_id uuid references users(id),
  direction text not null check (direction in ('in','out')),
  duration_seconds int,
  status text,
  recording_url text,
  transcript text,
  external_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);
create index on calls(contact_id, created_at desc);

create table documents (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  contact_id uuid not null references contacts(id) on delete cascade,
  name text not null,
  file_path text not null,
  doc_type text,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);
create index on documents(contact_id);

create table automations (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  name text not null,
  trigger text not null,
  conditions jsonb not null default '[]',
  actions jsonb not null default '[]',
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);

create table goals (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  user_id uuid references users(id),
  team text,
  month date not null,
  metric text not null,
  target numeric not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);

create table saved_views (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  user_id uuid not null references users(id) on delete cascade,
  screen text not null,
  name text not null,
  filters jsonb not null default '{}',
  columns jsonb not null default '[]',
  sort jsonb not null default '{}',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);

create table audit_log (
  id bigint generated always as identity primary key,
  account_id uuid not null,
  entity text not null,
  entity_id uuid not null,
  contact_id uuid,
  user_id uuid,
  action text not null,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);
create index on audit_log(contact_id, created_at desc);
create index on audit_log(account_id, created_at desc);

-- ───────────────────────── טריגרים ─────────────────────────
create or replace function tg_defaults() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.account_id is null then new.account_id := current_account_id(); end if;
    if new.created_by is null then new.created_by := auth.uid(); end if;
  else
    new.updated_at := now();
    new.account_id := old.account_id;   -- אי אפשר להעביר רשומה בין חשבונות
  end if;
  return new;
end $$;

create or replace function tg_contact_normalize() returns trigger
language plpgsql security definer set search_path = public as $$
declare cc text;
begin
  select default_country_code into cc from accounts where id = new.account_id;
  new.phone_e164 := normalize_phone(new.phone, coalesce(cc,'972'));
  new.email := nullif(lower(btrim(new.email)), '');
  if tg_op = 'UPDATE' then new.updated_by := auth.uid(); end if;
  if tg_op = 'INSERT' and new.status_id is null then
    select id into new.status_id from contact_statuses
     where account_id = new.account_id and is_default and deleted_at is null limit 1;
  end if;
  return new;
end $$;

-- לוג: שומר רק את השדות שהשתנו
create or replace function tg_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare b jsonb := '{}'; a jsonb := '{}'; k text; o jsonb; n jsonb; cid uuid;
begin
  if tg_op = 'INSERT' then
    n := to_jsonb(new);
    cid := case when tg_table_name = 'contacts' then new.id else (n->>'contact_id')::uuid end;
    insert into audit_log(account_id, entity, entity_id, contact_id, user_id, action, after)
    values (new.account_id, tg_table_name, new.id, cid, auth.uid(), 'create', null);
    return new;
  end if;
  o := to_jsonb(old); n := to_jsonb(new);
  for k in select jsonb_object_keys(n) loop
    if k in ('updated_at','updated_by','last_activity_at','full_name','phone_e164','response_seconds','ai_summary','ai_next_step','ai_summary_at') then continue; end if;
    if o->k is distinct from n->k then
      b := b || jsonb_build_object(k, o->k);
      a := a || jsonb_build_object(k, n->k);
    end if;
  end loop;
  if a = '{}'::jsonb then return new; end if;
  cid := case when tg_table_name = 'contacts' then new.id else (n->>'contact_id')::uuid end;
  insert into audit_log(account_id, entity, entity_id, contact_id, user_id, action, before, after)
  values (new.account_id, tg_table_name, new.id, cid, auth.uid(),
          case when a ? 'deleted_at' and new.deleted_at is not null then 'delete' else 'update' end, b, a);
  return new;
end $$;

-- פעולה ראשונה על מתעניין => זמן תגובה לליד + "טופל"
create or replace function tg_activity_touch() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.contact_id is null then return new; end if;
  update contacts set last_activity_at = now() where id = new.contact_id;
  if new.kind <> 'lead' and coalesce(new.custom->>'auto', '') <> 'true' then
    update leads set first_action_at = coalesce(first_action_at, now()),
                     handled_at = coalesce(handled_at, now()),
                     status = case when status = 'new' then 'handled' else status end
     where contact_id = new.contact_id and first_action_at is null and deleted_at is null;
  end if;
  return new;
end $$;

create or replace function tg_activity_done() returns trigger
language plpgsql as $$
begin
  if new.status = 'done' and old.status is distinct from 'done' then new.completed_at := now(); end if;
  if new.status <> 'done' then new.completed_at := null; end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['contact_statuses','pipeline_stages','media_sources','custom_field_defs','sms_templates',
    'projects','units','contacts','contact_persons','interfaces','leads','activities','opportunities','messages',
    'calls','documents','automations','goals','saved_views'] loop
    execute format('create trigger %I_defaults before insert or update on %I for each row execute function tg_defaults()', t, t);
  end loop;
  foreach t in array array['contacts','leads','activities','opportunities'] loop
    execute format('create trigger %I_audit after insert or update on %I for each row execute function tg_audit()', t, t);
  end loop;
end $$;

create trigger contacts_normalize before insert or update of phone, email, status_id on contacts
  for each row execute function tg_contact_normalize();
create trigger activities_touch after insert on activities for each row execute function tg_activity_touch();
create trigger activities_done before update on activities for each row execute function tg_activity_done();

create or replace function tg_users_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); new.account_id := old.account_id; return new; end $$;
create trigger users_touch before update on users for each row execute function tg_users_touch();

-- נציג לא יכול לשנות לעצמו תפקיד / סטטוס פעיל
create or replace function tg_users_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_admin()
     and (new.role is distinct from old.role or new.is_active is distinct from old.is_active) then
    raise exception 'only admin can change role or active flag';
  end if;
  return new;
end $$;
create trigger users_guard before update on users for each row execute function tg_users_guard();

-- ───────────────────────── הרשאות (RLS) ─────────────────────────
-- פרויקט נפרד: הלידים שלו מוסתרים ממי שלא בצוות הפרויקט (מנהלים רואים הכל)
create or replace function project_hidden(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select pid is not null and not is_manager() and coalesce((
    select p.separate_leads and not (auth.uid() = any(p.team_ids)) from projects p where p.id = pid and p.account_id = current_account_id()
  ), false)
$$;

-- מתעניין לא משויך שהגיע מפרויקט נפרד: מוסתר ממי שלא בצוות
create or replace function contact_hidden(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from leads l where l.contact_id = cid and l.deleted_at is null and project_hidden(l.project_id))
$$;

-- נציג שליד של המתעניין משויך אליו רואה את הכרטיס, גם כשהמתעניין שייך לנציג אחר (למשל ליד מפרויקט עם צוות משלו)
create or replace function has_my_lead(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from leads l where l.contact_id = cid and l.rep_id = auth.uid() and l.deleted_at is null)
$$;

create or replace function can_access_contact(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from contacts c
     where c.id = cid and c.account_id = current_account_id()
       and (is_manager() or c.owner_id = auth.uid() or c.is_public or has_my_lead(c.id)
            or (c.owner_id is null and not contact_hidden(c.id)))
  )
$$;

alter table accounts enable row level security;
create policy accounts_select on accounts for select to authenticated using (id = current_account_id());
create policy accounts_update on accounts for update to authenticated using (id = current_account_id() and is_admin());

alter table users enable row level security;
create policy users_select on users for select to authenticated using (account_id = current_account_id());
create policy users_update on users for update to authenticated
  using (account_id = current_account_id() and (id = auth.uid() or is_admin()))
  with check (account_id = current_account_id());

-- טבלאות הגדרה: כולם קוראים, מנהל/אדמין עורכים
do $$
declare t text;
begin
  foreach t in array array['contact_statuses','pipeline_stages','media_sources','custom_field_defs','sms_templates',
    'projects','units','interfaces','automations','goals'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I_select on %I for select to authenticated using (account_id = current_account_id())', t, t);
    execute format('create policy %I_insert on %I for insert to authenticated with check (account_id = current_account_id() and is_manager())', t, t);
    execute format('create policy %I_update on %I for update to authenticated using (account_id = current_account_id() and is_manager()) with check (account_id = current_account_id())', t, t);
    execute format('create policy %I_delete on %I for delete to authenticated using (account_id = current_account_id() and is_admin())', t, t);
  end loop;
end $$;

-- מתעניינים: נציג רואה את שלו + ציבורי + לא משויך; מנהל רואה הכול
alter table contacts enable row level security;
create policy contacts_select on contacts for select to authenticated
  using (account_id = current_account_id() and (is_manager() or owner_id = auth.uid() or is_public or has_my_lead(id) or (owner_id is null and not contact_hidden(id))));
create policy contacts_insert on contacts for insert to authenticated
  with check (account_id = current_account_id());
create policy contacts_update on contacts for update to authenticated
  using (account_id = current_account_id() and (is_manager() or owner_id = auth.uid() or has_my_lead(id) or (owner_id is null and not contact_hidden(id))))
  with check (account_id = current_account_id());
create policy contacts_delete on contacts for delete to authenticated
  using (account_id = current_account_id() and is_admin());

alter table leads enable row level security;
create policy leads_select on leads for select to authenticated
  using (account_id = current_account_id() and (is_manager() or rep_id = auth.uid() or ((rep_id is null or can_access_contact(contact_id)) and not project_hidden(project_id))));
create policy leads_insert on leads for insert to authenticated
  with check (account_id = current_account_id() and can_access_contact(contact_id));
create policy leads_update on leads for update to authenticated
  using (account_id = current_account_id() and (is_manager() or rep_id = auth.uid() or rep_id is null))
  with check (account_id = current_account_id());
create policy leads_delete on leads for delete to authenticated
  using (account_id = current_account_id() and is_admin());

alter table activities enable row level security;
create policy activities_select on activities for select to authenticated
  using (account_id = current_account_id()
         and (not is_private or owner_id = auth.uid() or created_by = auth.uid())
         and (is_manager() or owner_id = auth.uid() or created_by = auth.uid() or auth.uid() = any(participants)
              or (contact_id is not null and can_access_contact(contact_id))));
create policy activities_insert on activities for insert to authenticated
  with check (account_id = current_account_id() and (contact_id is null or can_access_contact(contact_id)));
create policy activities_update on activities for update to authenticated
  using (account_id = current_account_id() and (is_manager() or owner_id = auth.uid() or created_by = auth.uid()))
  with check (account_id = current_account_id());
create policy activities_delete on activities for delete to authenticated
  using (account_id = current_account_id() and is_admin());

-- טבלאות שתלויות במתעניין
do $$
declare t text;
begin
  foreach t in array array['contact_persons','opportunities','messages','calls','documents'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I_select on %I for select to authenticated using (account_id = current_account_id() and can_access_contact(contact_id))', t, t);
    execute format('create policy %I_insert on %I for insert to authenticated with check (account_id = current_account_id() and can_access_contact(contact_id))', t, t);
    execute format('create policy %I_update on %I for update to authenticated using (account_id = current_account_id() and can_access_contact(contact_id)) with check (account_id = current_account_id())', t, t);
    execute format('create policy %I_delete on %I for delete to authenticated using (account_id = current_account_id() and is_admin())', t, t);
  end loop;
end $$;

alter table saved_views enable row level security;
create policy saved_views_all on saved_views for all to authenticated
  using (account_id = current_account_id() and user_id = auth.uid())
  with check (account_id = current_account_id() and user_id = auth.uid());

alter table audit_log enable row level security;
create policy audit_select on audit_log for select to authenticated
  using (account_id = current_account_id() and (is_manager() or (contact_id is not null and can_access_contact(contact_id))));
-- אין policy לכתיבה: רק הטריגר (security definer) כותב ללוג.

-- ───────────────────────── תצוגות ו-RPC ─────────────────────────
-- טבלת הלידים: ליד + פרטי מתעניין, לעימוד/סינון/מיון בשרת
create view leads_view with (security_invoker = true) as
select l.*,
       c.full_name as contact_name, c.phone as contact_phone, c.phone_e164 as contact_phone_e164,
       c.email as contact_email, c.status_id as contact_status_id, c.owner_id as contact_owner_id,
       c.objections as contact_objections, m.name as media_name, c.phone_work as contact_phone_work
  from leads l join contacts c on c.id = l.contact_id
  left join media_sources m on m.id = l.media_id
 where l.deleted_at is null and c.deleted_at is null;

-- הזדמנויות מכירה + פרטי מתעניין/יחידה, ללוח הפייפליין ולדוחות
create view opportunities_view with (security_invoker = true) as
select o.*, c.full_name as contact_name, c.phone as contact_phone,
       p.name as project_name, u.unit_number, u.building, u.floor, u.list_price
  from opportunities o join contacts c on c.id = o.contact_id
  left join projects p on p.id = o.project_id
  left join units u on u.id = o.unit_id
 where o.deleted_at is null and c.deleted_at is null;

-- דוח לידים גנרי: קיבוץ לפי ממד אחד. משרת את סיכום שיווקי, פרסום, נציגים, גאוגרפי, פרמטרים, הרשמות ויחסי המרה.
-- רץ בהרשאות הקורא (RLS חל), כך שנציג רואה רק את הלידים שלו.
create or replace function leads_report(p_dim text, p_from timestamptz, p_to timestamptz, p_reps uuid[] default null)
returns table(key text, leads bigint, handled bigint, unhandled bigint, not_relevant bigint, meetings bigint, won bigint, won_value numeric, avg_response_min numeric, cost numeric, returning_leads bigint)
language sql stable set search_path = public as $$
  with base as (
    select l.*, c.status_id as c_status, c.city as c_city,
      case p_dim
        when 'media' then coalesce(m.name, 'ללא מקור')
        when 'rep' then coalesce(u.full_name, 'לא משויך')
        when 'status' then l.status
        when 'contact_status' then coalesce(cs.name, 'ללא סטטוס')
        when 'stage' then coalesce(ps.name, 'ללא תחנה')
        when 'city' then coalesce(nullif(l.city, ''), nullif(c.city, ''), 'לא ידוע')
        when 'device' then coalesce(nullif(l.device, ''), 'לא ידוע')
        when 'project' then coalesce(pr.name, 'ללא פרויקט')
        when 'campaign' then coalesce(nullif(l.campaign, ''), nullif(l.utm_campaign, ''), 'ללא קמפיין')
        when 'utm_source' then coalesce(nullif(l.utm_source, ''), 'ללא')
        when 'utm_medium' then coalesce(nullif(l.utm_medium, ''), 'ללא')
        when 'interface' then coalesce(i.name, 'הזנה ידנית')
        when 'day' then to_char(l.created_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD')
        when 'month' then to_char(l.created_at at time zone 'Asia/Jerusalem', 'YYYY-MM')
        when 'hour' then to_char(l.created_at at time zone 'Asia/Jerusalem', 'HH24') || ':00'
        when 'weekday' then to_char(l.created_at at time zone 'Asia/Jerusalem', 'D')
        else 'הכול'
      end as k,
      m.monthly_cost as m_cost, m.id as m_id,
      exists (select 1 from activities a where a.contact_id = l.contact_id and a.kind = 'meeting'
                 and a.deleted_at is null and a.status <> 'cancelled' and a.created_at >= l.created_at) as has_meeting,
      (select sum(coalesce(o.price, 0) - coalesce(o.discount, 0)) from opportunities o
        where o.contact_id = l.contact_id and o.status = 'won' and o.deleted_at is null) as won_sum
    from leads l
    join contacts c on c.id = l.contact_id and c.deleted_at is null
    left join media_sources m on m.id = l.media_id
    left join users u on u.id = l.rep_id
    left join contact_statuses cs on cs.id = c.status_id
    left join pipeline_stages ps on ps.id = l.stage_id
    left join projects pr on pr.id = l.project_id
    left join interfaces i on i.id = l.interface_id
    where l.deleted_at is null and l.created_at >= p_from and l.created_at <= p_to
      and (p_reps is null or l.rep_id = any(p_reps))
  )
  select k, count(*), count(*) filter (where status = 'handled'), count(*) filter (where status = 'new'),
         count(*) filter (where status = 'not_relevant'),
         count(*) filter (where has_meeting), count(*) filter (where won_sum is not null), coalesce(sum(won_sum), 0),
         round(avg(response_seconds) / 60.0, 1),
         -- עלות: רלוונטית רק בקיבוץ לפי מדיה (עלות חודשית יחסית לאורך התקופה)
         case when p_dim = 'media' then round(max(m_cost) * greatest(1, extract(epoch from (p_to - p_from)) / 2629800.0)::numeric, 0) end,
         count(*) filter (where is_returning)
    from base group by k order by 2 desc limit 500
$$;

-- מרכז שליטה: מדדי החודש
create or replace function dashboard_summary(p_from timestamptz, p_to timestamptz, p_reps uuid[] default null)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'leads', (select count(*) from leads l where l.deleted_at is null and l.created_at between p_from and p_to and (p_reps is null or l.rep_id = any(p_reps))),
    'unhandled', (select count(*) from leads l where l.deleted_at is null and l.status = 'new' and l.created_at between p_from and p_to and (p_reps is null or l.rep_id = any(p_reps))),
    'avg_response_min', (select round(avg(response_seconds) / 60.0, 1) from leads l where l.deleted_at is null and l.created_at between p_from and p_to and (p_reps is null or l.rep_id = any(p_reps))),
    'new_contacts', (select count(*) from contacts c where c.deleted_at is null and c.created_at between p_from and p_to and (p_reps is null or c.owner_id = any(p_reps))),
    'meetings', (select count(*) from activities a where a.deleted_at is null and a.kind = 'meeting' and a.status <> 'cancelled' and a.start_at between p_from and p_to and (p_reps is null or a.owner_id = any(p_reps))),
    'opps_created', (select count(*) from opportunities o where o.deleted_at is null and o.created_at between p_from and p_to and (p_reps is null or o.owner_id = any(p_reps))),
    'opps_open', (select count(*) from opportunities o where o.deleted_at is null and o.status = 'open' and (p_reps is null or o.owner_id = any(p_reps))),
    'opps_open_value', (select coalesce(sum(coalesce(price,0) - coalesce(discount,0)), 0) from opportunities o where o.deleted_at is null and o.status = 'open' and (p_reps is null or o.owner_id = any(p_reps))),
    'opps_neglected', (select count(*) from opportunities o where o.deleted_at is null and o.status = 'open' and o.updated_at < now() - interval '14 days' and (p_reps is null or o.owner_id = any(p_reps))),
    'forecast_value', (select coalesce(sum(coalesce(price,0) - coalesce(discount,0)), 0) from opportunities o where o.deleted_at is null and o.status = 'open' and o.expected_close between p_from::date and p_to::date and (p_reps is null or o.owner_id = any(p_reps))),
    'won', (select count(*) from opportunities o where o.deleted_at is null and o.status = 'won' and o.closed_at between p_from and p_to and (p_reps is null or o.owner_id = any(p_reps))),
    'won_value', (select coalesce(sum(coalesce(price,0) - coalesce(discount,0)), 0) from opportunities o where o.deleted_at is null and o.status = 'won' and o.closed_at between p_from and p_to and (p_reps is null or o.owner_id = any(p_reps))),
    'cancelled', (select count(*) from opportunities o where o.deleted_at is null and o.status in ('lost','cancelled') and o.closed_at between p_from and p_to and (p_reps is null or o.owner_id = any(p_reps)))
  )
$$;

-- סגירת הזדמנות: תאריך סגירה + סטטוס היחידה (שמורה / נמכרה / חזרה למלאי)
create or replace function tg_opportunity_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    new.closed_at := case when new.status = 'open' then null else now() end;
  end if;
  if tg_op = 'INSERT' and new.status <> 'open' and new.closed_at is null then new.closed_at := now(); end if;
  if new.unit_id is not null then
    update units set status = case new.status when 'won' then 'sold' when 'open' then 'reserved' else 'available' end
     where id = new.unit_id and account_id = new.account_id
       and status is distinct from case new.status when 'won' then 'sold' when 'open' then 'reserved' else 'available' end;
  end if;
  if tg_op = 'UPDATE' and old.unit_id is not null and old.unit_id is distinct from new.unit_id then
    update units set status = 'available' where id = old.unit_id and account_id = new.account_id;
  end if;
  return new;
end $$;
create trigger opportunities_sync before insert or update on opportunities for each row execute function tg_opportunity_sync();

-- חיפוש גלובלי: שם / טלפון / מייל / חברה
create or replace function search_contacts(q text, lim int default 10)
returns setof contacts language sql stable set search_path = public as $$
  with p as (select btrim(q) as q, regexp_replace(q, '[^0-9]', '', 'g') as digits)
  select c.* from contacts c, p
   where c.deleted_at is null and length(p.q) >= 2
     and ( c.full_name ilike '%' || p.q || '%'
        or c.email ilike '%' || p.q || '%'
        or c.company ilike '%' || p.q || '%'
        or (length(p.digits) >= 3 and c.phone_e164 like '%' || ltrim(p.digits, '0') || '%') )
   order by (c.full_name ilike p.q || '%') desc, similarity(c.full_name, p.q) desc, c.created_at desc
   limit least(lim, 50)
$$;

-- איתור כפילות לפי טלפון או מייל
create or replace function find_duplicate_contact(p_phone text, p_email text)
returns setof contacts language sql stable set search_path = public as $$
  select c.* from contacts c
   where c.account_id = current_account_id() and c.deleted_at is null
     and ( (normalize_phone(p_phone, (select default_country_code from accounts where id = current_account_id())) is not null
            and c.phone_e164 = normalize_phone(p_phone, (select default_country_code from accounts where id = current_account_id())))
        or (nullif(btrim(p_email),'') is not null and c.email = lower(btrim(p_email))) )
   order by c.created_at limit 5
$$;

-- כללי חלוקת לידים: לפי פרויקט ו/או מקור הגעה. הכלל הספציפי ביותר קובע.
create table lead_routing_rules (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  name text not null,
  project_id uuid references projects(id),
  media_id uuid references media_sources(id),
  rep_id uuid not null references users(id),
  sort_order int not null default 100,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);
create trigger lead_routing_rules_defaults before insert or update on lead_routing_rules for each row execute function tg_defaults();
alter table lead_routing_rules enable row level security;
create policy lead_routing_rules_select on lead_routing_rules for select to authenticated using (account_id = current_account_id());
create policy lead_routing_rules_write on lead_routing_rules for all to authenticated
  using (account_id = current_account_id() and is_manager()) with check (account_id = current_account_id() and is_manager());

create or replace function route_lead(p_account uuid, p_project uuid, p_media uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select r.rep_id from lead_routing_rules r join users u on u.id = r.rep_id and u.is_active and u.deleted_at is null
   where r.account_id = p_account and r.is_active and r.deleted_at is null
     and (r.project_id is null or r.project_id = p_project) and (r.media_id is null or r.media_id = p_media)
   order by (r.project_id is not null)::int + (r.media_id is not null)::int desc, r.sort_order, r.created_at limit 1
$$;
revoke execute on function route_lead(uuid, uuid, uuid) from public, anon, authenticated;

-- קליטת ליד: מאתר מתעניין קיים (טלפון/מייל) או יוצר חדש, פותח ליד, משייך איש מכירות ופותח לו משימה.
-- שיוך איש מכירות: מהפנייה ← ברירת המחדל של הממשק ← איש המכירות של המתעניין ← כלל חלוקה (פרויקט / מקור) ← סבב בין הנציגים הפעילים.
create or replace function ingest_lead(p_account uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  cc text; v_phone text; v_email text; v_contact contacts; v_lead uuid; v_existing uuid;
  v_media uuid; v_project uuid; v_rep uuid; v_new boolean := false; v_idem text; v_if interfaces; v_auto boolean; v_name text;
  v_proj projects; v_proj_rule boolean := false;
begin
  if p_account is null then raise exception 'account required'; end if;
  -- קריאה מתוך האפליקציה: מותר רק לחשבון של המשתמש
  if auth.uid() is not null and p_account is distinct from current_account_id() then
    raise exception 'forbidden';
  end if;
  select default_country_code, auto_assign into cc, v_auto from accounts where id = p_account;
  v_phone := normalize_phone(payload->>'phone', coalesce(cc,'972'));
  v_email := nullif(lower(btrim(payload->>'email')), '');
  if v_phone is null and v_email is null then raise exception 'phone or email required'; end if;

  v_idem := nullif(payload->>'idempotency_key','');
  if v_idem is not null then
    select id into v_existing from leads where account_id = p_account and idempotency_key = v_idem;
    if v_existing is not null then
      return jsonb_build_object('lead_id', v_existing, 'contact_id',
             (select contact_id from leads where id = v_existing), 'duplicate', true);
    end if;
  end if;

  if nullif(payload->>'interface_id','') is not null then
    select * into v_if from interfaces where id = (payload->>'interface_id')::uuid and account_id = p_account and deleted_at is null;
  end if;

  select * into v_contact from contacts
   where account_id = p_account and deleted_at is null
     and ((v_phone is not null and phone_e164 = v_phone) or (v_email is not null and email = v_email))
   order by created_at limit 1;

  -- מספר שנחסם בכרטיס המתעניין לא נפתח כליד חדש
  if v_contact.is_blocked then
    return jsonb_build_object('contact_id', v_contact.id, 'blocked', true);
  end if;

  if nullif(payload->>'media','') is not null then
    select id into v_media from media_sources
     where account_id = p_account and lower(name) = lower(payload->>'media') and deleted_at is null limit 1;
    if v_media is null then
      insert into media_sources(account_id, name) values (p_account, payload->>'media') returning id into v_media;
    end if;
  end if;
  v_media := coalesce(v_media, v_if.default_media_id);
  if nullif(payload->>'project','') is not null then
    select id into v_project from projects
     where account_id = p_account and lower(name) = lower(payload->>'project') and deleted_at is null limit 1;
  end if;
  v_project := coalesce(v_project, v_if.project_id);

  if v_project is not null then select * into v_proj from projects where id = v_project; end if;
  v_rep := coalesce(nullif(payload->>'rep_id','')::uuid, v_if.default_rep_id);
  -- פרויקט עם קליטה משלו: איש מכירות קבוע, סבב בצוות הפרויקט, או מאגר לא משויך
  if v_rep is null and coalesce(v_proj.lead_mode, 'account') <> 'account' then
    if v_proj.lead_mode = 'fixed' then
      select id into v_rep from users where id = v_proj.lead_rep_id and account_id = p_account and is_active and deleted_at is null;
    elsif v_proj.lead_mode = 'rotation' then
      select u.id into v_rep from users u
       where u.account_id = p_account and u.is_active and u.deleted_at is null and u.id = any(v_proj.team_ids)
       order by (select max(l.created_at) from leads l where l.rep_id = u.id and l.project_id = v_project) asc nulls first, u.created_at limit 1;
    end if;
    v_proj_rule := v_rep is not null or v_proj.lead_mode = 'pool';
  end if;
  if v_rep is null and not v_proj_rule then
    v_rep := coalesce(v_contact.owner_id, route_lead(p_account, v_project, v_media));
  end if;
  if v_rep is null and not v_proj_rule and coalesce(v_auto, true) then
    -- סבב: הנציג הפעיל שקיבל ליד לפני הכי הרבה זמן
    select u.id into v_rep from users u
     where u.account_id = p_account and u.is_active and u.deleted_at is null and u.role = 'rep'
     order by (select max(l.created_at) from leads l where l.rep_id = u.id) asc nulls first, u.created_at limit 1;
  end if;

  v_name := btrim(coalesce(payload->>'name', coalesce(payload->>'first_name','') || ' ' || coalesce(payload->>'last_name','')));
  if v_contact.id is null then
    v_new := true;
    insert into contacts(account_id, first_name, last_name, phone, email, city, owner_id, custom)
    values (p_account,
            coalesce(nullif(payload->>'first_name',''), split_part(v_name, ' ', 1)),
            coalesce(nullif(payload->>'last_name',''), nullif(btrim(substr(v_name, length(split_part(v_name, ' ', 1)) + 1)), '')),
            payload->>'phone', v_email, payload->>'city', v_rep, coalesce(payload->'custom','{}'::jsonb))
    returning * into v_contact;
  elsif v_contact.owner_id is null and v_rep is not null then
    update contacts set owner_id = v_rep where id = v_contact.id;
  end if;

  insert into leads(account_id, contact_id, project_id, media_id, interface_id, campaign, ad_group, ad,
                    utm_source, utm_medium, utm_campaign, utm_content, utm_term, gclid, fbclid, fbc,
                    campaign_id, adgroup_id, ad_id, device, city, content, rep_id, is_returning, idempotency_key, custom, direction)
  values (p_account, v_contact.id, v_project, v_media, v_if.id,
          payload->>'campaign', payload->>'ad_group', payload->>'ad',
          payload->>'utm_source', payload->>'utm_medium', payload->>'utm_campaign', payload->>'utm_content', payload->>'utm_term',
          payload->>'gclid', payload->>'fbclid', payload->>'fbc',
          payload->>'campaign_id', payload->>'adgroup_id', payload->>'ad_id',
          payload->>'device', payload->>'city', payload->>'content',
          v_rep, not v_new, v_idem, coalesce(payload->'lead_custom','{}'::jsonb),
          case when payload->>'direction' = 'outbound' then 'outbound' else 'inbound' end)
  returning id into v_lead;

  if v_if.id is not null then update interfaces set last_lead_at = now() where id = v_if.id; end if;

  insert into activities(account_id, contact_id, lead_id, kind, subject, body, status, owner_id)
  values (p_account, v_contact.id, v_lead, 'lead',
          case when v_new then 'ליד חדש' else 'ליד חוזר' end, payload->>'content', 'done', v_rep);

  -- משימת טיפול לאיש המכירות. מסומנת auto כדי שלא תיחשב כטיפול בליד.
  if v_rep is not null then
    insert into activities(account_id, contact_id, lead_id, kind, subject, body, status, owner_id, start_at, end_at, priority, custom)
    values (p_account, v_contact.id, v_lead, 'task', 'ליד חדש: ליצור קשר', payload->>'content', 'open', v_rep,
            now(), now() + interval '30 minutes', 'high', '{"auto": true}');
  end if;

  return jsonb_build_object('lead_id', v_lead, 'contact_id', v_contact.id, 'new_contact', v_new, 'rep_id', v_rep);
end $$;

-- מפתח קליטה לממשק: נוצר פעם אחת, נשמר רק כ-hash. הקישור לקליטה נושא את המפתח.
create or replace function create_interface_key(p_interface uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_key text;
begin
  if not is_manager() then raise exception 'forbidden'; end if;
  v_key := 'lk_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  update interfaces set key_hash = encode(sha256(v_key::bytea), 'hex'), key_prefix = left(v_key, 9)
   where id = p_interface and account_id = current_account_id();
  if not found then raise exception 'interface not found'; end if;
  return v_key;
end $$;

-- קליטה חיצונית לפי מפתח ממשק (דפי נחיתה, Zapier / Make, פונקציית ה-webhook של פייסבוק)
create or replace function ingest_lead_by_key(p_key text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_if interfaces;
begin
  select * into v_if from interfaces
   where key_hash = encode(sha256(p_key::bytea), 'hex') and is_active and deleted_at is null;
  if v_if.id is null then raise exception 'invalid key' using errcode = '28000'; end if;
  return ingest_lead(v_if.account_id, payload || jsonb_build_object('interface_id', v_if.id));
end $$;
revoke execute on function create_interface_key(uuid) from public, anon;
grant execute on function create_interface_key(uuid) to authenticated;
grant execute on function ingest_lead_by_key(text, jsonb) to anon, authenticated, service_role;

-- נתוני ברירת מחדל לחשבון חדש (הסטטוסים והמקורות של פרו גריס כפי שמופו מ-Bmby)
create or replace function seed_account_defaults(p_account uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into contact_statuses(account_id, name, color, sort_order, is_default) values
    (p_account,'ליד חדש','#2563eb',10,true),
    (p_account,'לא נוצר קשר','#f59e0b',20,false),
    (p_account,'נוצר קשר','#0ea5e9',30,false),
    (p_account,'תואמה פגישה','#8b5cf6',40,false),
    (p_account,'פגישה 1','#7c3aed',50,false),
    (p_account,'התקיימה פגישה','#6d28d9',60,false),
    (p_account,'ממתין לדירה','#14b8a6',70,false),
    (p_account,'סגר עסקה','#16a34a',80,false),
    (p_account,'מלווה משקיעים','#0f766e',90,false),
    (p_account,'לא רלוונטי','#94a3b8',100,false);
  insert into pipeline_stages(account_id, name, color, sort_order, kind) values
    (p_account,'ליד חדש','#2563eb',10,'open'),
    (p_account,'שיחת היכרות','#0ea5e9',20,'open'),
    (p_account,'פגישה','#8b5cf6',30,'open'),
    (p_account,'הצעת מחיר','#f59e0b',40,'open'),
    (p_account,'משא ומתן','#f97316',50,'open'),
    (p_account,'עסקה נסגרה','#16a34a',60,'won'),
    (p_account,'לא נסגר','#94a3b8',70,'lost');
  insert into media_sources(account_id, name, channel) values
    (p_account,'facebook','ממומן'),(p_account,'TABOOLA','ממומן'),(p_account,'OUTBRAIN','ממומן'),
    (p_account,'Website','אורגני'),(p_account,'מלווי משקיעים','שותפים');
  insert into sms_templates(account_id, name, body, sort_order) values
    (p_account,'נציגנו עסוקים כרגע','שלום {שם}, נציגינו עסוקים כרגע. נחזור אליך בהקדם.',10),
    (p_account,'נשמח לחזור אליך','שלום {שם}, נשמח לחזור אליך. מתי נוח לך?',20),
    (p_account,'נסיתי ליצור עמך קשר','שלום {שם}, ניסיתי ליצור עמך קשר ולא הצלחתי. אשמח שתחזור אליי.',30),
    (p_account,'להגיע בעזרת waze','שלום {שם}, מצורף קישור ניווט למשרדנו: {waze}',40);
  insert into custom_field_defs(account_id, entity, key, label, field_type, options, sort_order) values
    (p_account,'activity','meeting_place','היכן התקיימה','select','["במשרד","בזום"]',10),
    (p_account,'contact','seriousness','רצינות מתעניין','select','["גבוהה","בינונית","נמוכה"]',10);
end $$;

-- משתמש ראשון: פותח חשבון, הופך לאדמין וזורע ברירות מחדל
create or replace function bootstrap_account(p_company text, p_full_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_account uuid; v_email text;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if exists (select 1 from users where id = auth.uid()) then raise exception 'user already belongs to an account'; end if;
  select email into v_email from auth.users where id = auth.uid();
  insert into accounts(name) values (p_company) returning id into v_account;
  insert into users(id, account_id, full_name, email, role) values (auth.uid(), v_account, p_full_name, v_email, 'admin');
  perform seed_account_defaults(v_account);
  return v_account;
end $$;

-- הזמנת משתמשים: אדמין מזמין לפי מייל; המוזמן נרשם עם אותו מייל ומצורף לחשבון
create table invites (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  email text not null,
  full_name text not null,
  role text not null default 'rep' check (role in ('admin','manager','rep','callcenter')),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);
create unique index invites_email on invites(lower(email)) where accepted_at is null and deleted_at is null;
create trigger invites_defaults before insert or update on invites for each row execute function tg_defaults();
alter table invites enable row level security;
create policy invites_admin on invites for all to authenticated
  using (account_id = current_account_id() and is_admin())
  with check (account_id = current_account_id() and is_admin());

create or replace function accept_invite() returns boolean
language plpgsql security definer set search_path = public as $$
declare v_email text; v_inv invites;
begin
  if auth.uid() is null or exists (select 1 from users where id = auth.uid()) then return false; end if;
  -- רק מייל מאומת יכול לממש הזמנה
  select lower(email) into v_email from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if v_email is null then return false; end if;
  select * into v_inv from invites where lower(email) = v_email and accepted_at is null and deleted_at is null limit 1;
  if v_inv.id is null then return false; end if;
  insert into users(id, account_id, full_name, email, role) values (auth.uid(), v_inv.account_id, v_inv.full_name, v_email, v_inv.role);
  update invites set accepted_at = now() where id = v_inv.id;
  return true;
end $$;
revoke execute on function accept_invite() from public, anon;
grant execute on function accept_invite() to authenticated;

-- הרשאות הרצה: פונקציות פנימיות לא נחשפות ל-API
revoke execute on function seed_account_defaults(uuid) from public, anon, authenticated;
revoke execute on function ingest_lead(uuid, jsonb) from public, anon;
grant execute on function ingest_lead(uuid, jsonb) to authenticated, service_role;
revoke execute on function bootstrap_account(text, text) from public, anon;
grant execute on function bootstrap_account(text, text) to authenticated;

-- Realtime: ליד חדש / פעילות חדשה נדחפים למסך בלי רענון
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table leads, activities, contacts;
  end if;
end $$;

-- ───────────────────────── הקשחה ─────────────────────────
-- פונקציות טריגר לא נקראות דרך ה-API; פונקציות עזר להרשאות רק למשתמש מחובר
do $$
declare f text;
begin
  foreach f in array array['tg_defaults()','tg_contact_normalize()','tg_audit()','tg_activity_touch()','tg_activity_done()','tg_users_touch()','tg_users_guard()','tg_opportunity_sync()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['current_account_id()','current_user_role()','is_manager()','is_admin()','can_access_contact(uuid)','project_hidden(uuid)','contact_hidden(uuid)','has_my_lead(uuid)',
    'search_contacts(text, int)','find_duplicate_contact(text, text)','leads_report(text, timestamptz, timestamptz, uuid[])','dashboard_summary(timestamptz, timestamptz, uuid[])'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
alter function normalize_phone(text, text) set search_path = public;
alter function tg_activity_done() set search_path = public;
alter function tg_users_touch() set search_path = public;
