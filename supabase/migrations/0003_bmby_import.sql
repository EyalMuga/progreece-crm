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
create unique index if not exists projects_legacy on projects(account_id, legacy_id) where legacy_id is not null;
create unique index if not exists units_legacy on units(account_id, legacy_id) where legacy_id is not null;
create unique index if not exists opportunities_legacy on opportunities(account_id, legacy_id) where legacy_id is not null;

-- מספר מתוך טקסט כמו "€ 67,500.00 (₪ 240,084;$ 73,713)"
create or replace function bmby_num(s text) returns numeric language sql immutable as $$
  select nullif(replace((regexp_match(coalesce(s,''), '-?[\d,]+(?:\.\d+)?'))[1], ',', ''), '')::numeric
$$;
create or replace function bmby_cur(s text) returns text language sql immutable as $$
  select case left(btrim(coalesce(s,'')), 1) when '€' then 'EUR' when '₪' then 'ILS' when '$' then 'USD' when '£' then 'GBP' else 'EUR' end
$$;

-- הזדמנויות מכירה (הצעות מחיר / רכישות) מ-Bmby: פרויקט לכל בניין, יחידה לכל מוצר, הזדמנות לכל הצעה
create or replace function bmby_apply_offers(p_account uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n_proj int; n_units int; n_opps int; n_skipped int;
begin
  -- מוצרים: כל המוצרים מהקטלוג + מוצרים שמופיעים בהצעות
  create temp table _prod on commit drop as
  select distinct on (pid) pid, name,
         btrim(regexp_replace(name, '\s*קומה.*$', '')) building,
         (regexp_match(name, 'קומה\s*(\d+)'))[1]::int floor
    from (
      select row->>'id' pid, btrim(row->>'name') name from import_staging where account_id = p_account and kind = 'product'
      union all
      select it->>'product_id', btrim(it->>'product') from import_staging s, jsonb_array_elements(s.row->'items') it
       where s.account_id = p_account and s.kind = 'offer_detail' and coalesce(it->>'product_id', '') <> ''
    ) x where coalesce(pid, '') <> '' and coalesce(name, '') <> '' order by pid;

  insert into projects(account_id, name, legacy_id, status)
  select distinct on (building) p_account, building, 'BB:' || building, 'active' from _prod
  on conflict (account_id, legacy_id) where legacy_id is not null do nothing;
  get diagnostics n_proj = row_count;

  insert into units(account_id, project_id, unit_number, floor, unit_type, legacy_id, custom)
  select p_account, pr.id,
         case when p.name ~ 'קומה' then btrim(substring(p.name from 'קומה.*$')) else p.name end,
         p.floor, 'דירה', 'BP' || p.pid, jsonb_build_object('bmby_product', p.name)
    from _prod p join projects pr on pr.account_id = p_account and pr.legacy_id = 'BB:' || p.building
  on conflict (account_id, legacy_id) where legacy_id is not null do nothing;
  get diagnostics n_units = row_count;

  alter table opportunities disable trigger opportunities_audit;
  with o as (
    select distinct on (s.row->>'offer_id') s.row r from import_staging s
     where s.account_id = p_account and s.kind = 'offer' order by s.row->>'offer_id', s.id desc
  ), d as (
    select distinct on (s.row->>'offer_id') s.row->>'offer_id' oid, s.row dr from import_staging s
     where s.account_id = p_account and s.kind = 'offer_detail' order by s.row->>'offer_id', s.id desc
  ), src as (
    select o.r, d.dr, c.id contact_id,
           coalesce(d.dr->>'childOfferStatusID', o.r->>'סטאטוס') st,
           bmby_cur(o.r->>'סכום הצעה') cur,
           (select u.id from units u where u.account_id = p_account and u.legacy_id = 'BP' || (d.dr->'items'->0->>'product_id')) unit_id,
           (select coalesce(sum(bmby_num(it->>'total')), 0) from jsonb_array_elements(coalesce(d.dr->'items', '[]')) it) items_total
      from o left join d on d.oid = o.r->>'offer_id'
      join contacts c on c.account_id = p_account and c.legacy_id = o.r->>'bmby_id'
  ), ins as (
    insert into opportunities(account_id, contact_id, project_id, unit_id, stage_id, owner_id, price, currency, status,
                              expected_close, closed_at, legacy_id, custom, created_at)
    select p_account, s.contact_id, (select project_id from units where id = s.unit_id), s.unit_id,
      (select id from pipeline_stages ps where ps.account_id = p_account and ps.kind = case x.status when 'won' then 'won' when 'open' then 'open' else 'lost' end
        and (x.status <> 'open' or ps.name = 'הצעת מחיר') order by ps.sort_order limit 1),
      bmby_user(p_account, coalesce(s.dr->>'users', s.r->>'משתמש')),
      coalesce(nullif(s.items_total, 0), bmby_num(s.r->>'סכום הצעה')), s.cur, x.status,
      case when s.dr->>'expectedToClose' ~ '^\d{1,2}/\d{2}$'
           then make_date(2000 + split_part(s.dr->>'expectedToClose', '/', 2)::int, split_part(s.dr->>'expectedToClose', '/', 1)::int, 1) end,
      case when x.status <> 'open' then coalesce(bmby_ts(s.dr->>'statusDate'), bmby_ts(s.dr->>'bidDate'), bmby_ts(s.r->>'תאריך הצעה')) end,
      'BO' || (s.r->>'offer_id'),
      jsonb_strip_nulls(jsonb_build_object(
        'bmby_offer_id', s.r->>'offer_id', 'status_label', s.st,
        'status_date', to_char(bmby_ts(s.dr->>'statusDate'), 'YYYY-MM-DD'),
        'contract_end', to_char(bmby_ts(s.dr->>'endContractDate'), 'YYYY-MM-DD'),
        'products', s.r->>'מוצרים', 'amount_text', s.r->>'סכום הצעה',
        'paid', bmby_num(s.r->>'שולם'), 'paid_currency', bmby_cur(s.r->>'שולם'),
        'relevant', coalesce(s.r->>'רלוונטי', '') <> 'לא רלוונטי',
        'cancelled_amount', nullif(bmby_num(s.dr->>'canceledAmount'), 0),
        'notes', nullif(array_to_string(array(select jsonb_array_elements_text(coalesce(s.dr->'textareas', '[]'))), ' · '), ''),
        'interested', s.r->>'interested',
        'items', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'product', it->>'product', 'quantity', bmby_num(it->>'quantity'), 'unit_type', it->>'unitType',
            'price', bmby_num(it->>'price'), 'discount', nullif(bmby_num(it->>'discount'), 0), 'total', bmby_num(it->>'total'),
            'status', it->>'line_status', 'delivery_date', it->>'deliveryDate', 'comment', it->>'comment')))
          from jsonb_array_elements(coalesce(s.dr->'items', '[]')) it)
      )),
      coalesce(bmby_ts(s.dr->>'bidDate'), bmby_ts(s.r->>'תאריך הצעה'), now())
    from src s cross join lateral (select case
        when s.st in ('רכש', 'סגור', 'חייב', 'נחתם', 'נחתם חוזה') then 'won'
        when s.st in ('בוטל', 'ביטול') then 'cancelled'
        when s.st in ('הפסד', 'לא רלוונטי') then 'lost'
        else 'open' end status) x
    on conflict (account_id, legacy_id) where legacy_id is not null do update set
      project_id = excluded.project_id, unit_id = excluded.unit_id, stage_id = excluded.stage_id, owner_id = excluded.owner_id,
      price = excluded.price, currency = excluded.currency, status = excluded.status, expected_close = excluded.expected_close,
      closed_at = excluded.closed_at, custom = excluded.custom, created_at = excluded.created_at
    returning 1
  ) select count(*) into n_opps from ins;
  alter table opportunities enable trigger opportunities_audit;

  select count(distinct row->>'offer_id') into n_skipped from import_staging s
   where s.account_id = p_account and s.kind = 'offer'
     and not exists (select 1 from contacts c where c.account_id = p_account and c.legacy_id = s.row->>'bmby_id');

  -- פרויקטים בלי הצעה בשנה וחצי האחרונות: לארכיון (לא יופיעו בבורר הפרויקטים, אפשר להחזיר בהגדרות)
  update projects p set status = case when exists (select 1 from opportunities o where o.project_id = p.id and o.created_at > now() - interval '18 months') then 'active' else 'archived' end
   where p.account_id = p_account and p.legacy_id like 'BB:%';

  return jsonb_build_object('projects_new', n_proj, 'units_new', n_units, 'opportunities', n_opps, 'skipped_no_contact', n_skipped);
end $$;
revoke execute on function bmby_apply_offers(uuid) from public, anon, authenticated;

-- הסכומים שנרשמו ב-Bmby בשקלים הם למעשה אירו: המטבע תמיד EUR, הסכום לא משתנה
create or replace function bmby_cur(s text) returns text language sql immutable as $$ select 'EUR'::text $$;
