-- הרחבה לחברות נוספות: מטבע לכל חברה, סימון אונבורדינג, ניתוב לידי פייסבוק לפי עמוד, וייבוא מתעניינים מקובץ.

-- מטבע ברירת מחדל לחברה. חשבונות שכבר קיימים (פרו גריס) עובדים באירו ונחשבים כמי שסיימו הקמה.
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'accounts' and column_name = 'currency') then
    alter table accounts add column currency text not null default 'ILS' check (currency in ('ILS','EUR','USD'));
    update accounts set currency = 'EUR', settings = coalesce(settings, '{}'::jsonb) || '{"onboarded": true}'::jsonb;
  end if;
end $$;

-- מחיר ביחידה / בהזדמנות בלי מטבע מקבל את מטבע החברה
create or replace function tg_default_currency() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.currency is null then select currency into new.currency from accounts where id = new.account_id; end if;
  return new;
end $$;
alter table units alter column currency drop default;
alter table opportunities alter column currency drop default;
-- השם מתחיל ב-zz כדי לרוץ אחרי tg_defaults שממלא את account_id
drop trigger if exists zz_units_currency on units;
create trigger zz_units_currency before insert on units for each row execute function tg_default_currency();
drop trigger if exists zz_opportunities_currency on opportunities;
create trigger zz_opportunities_currency before insert on opportunities for each row execute function tg_default_currency();
revoke execute on function tg_default_currency() from public, anon, authenticated;

-- ליד מפייסבוק מנותב לחברה לפי העמוד שחובר בהגדרות (fb_pages). נקרא רק מפונקציית הקצה, אחרי אימות החתימה של פייסבוק.
create or replace function ingest_lead_for_page(p_page text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_acc uuid; v_if uuid;
begin
  select account_id into v_acc from fb_pages where page_id = p_page and subscribed;
  if v_acc is null then raise exception 'page is not connected' using errcode = '28000'; end if;
  select id into v_if from interfaces
   where account_id = v_acc and is_active and deleted_at is null
   order by (name ilike '%facebook%' or name ilike '%פייסבוק%') desc, (kind = 'webhook') desc, created_at limit 1;
  return ingest_lead(v_acc, payload || case when v_if is null then '{}'::jsonb else jsonb_build_object('interface_id', v_if) end);
end $$;
revoke execute on function ingest_lead_for_page(text, jsonb) from public, anon, authenticated;
grant execute on function ingest_lead_for_page(text, jsonb) to service_role;

-- ייבוא מתעניינים מקובץ (אקסל / CSV) בידי אדמין או מנהל. מתעניין קיים (טלפון או מייל) לא נכפל.
-- שורה: name | first_name, last_name, phone, phone2, email, city, notes, status, owner (שם או מייל), media, project, date
create or replace function import_contacts(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_acc uuid := current_account_id(); r jsonb; cc text; v_phone text; v_email text; v_first text; v_last text; v_name text;
  v_c uuid; v_status uuid; v_owner uuid; v_media uuid; v_project uuid; v_at timestamptz;
  n_new int := 0; n_dup int := 0; n_bad int := 0;
begin
  if v_acc is null or not is_manager() then raise exception 'not allowed' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then raise exception 'send up to 500 rows' using errcode = '22023'; end if;
  select default_country_code into cc from accounts where id = v_acc;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_phone := nullif(btrim(r->>'phone'), ''); v_email := nullif(lower(btrim(r->>'email')), '');
    v_first := nullif(btrim(r->>'first_name'), ''); v_last := nullif(btrim(r->>'last_name'), ''); v_name := nullif(btrim(r->>'name'), '');
    if v_first is null and v_name is not null then
      v_first := split_part(v_name, ' ', 1);
      v_last := coalesce(v_last, nullif(btrim(substr(v_name, length(v_first) + 1)), ''));
    end if;
    if (v_phone is null and v_email is null) or (v_first is null and v_last is null and v_phone is null) then n_bad := n_bad + 1; continue; end if;
    select c.id into v_c from contacts c
     where c.account_id = v_acc and c.deleted_at is null
       and ((normalize_phone(v_phone, cc) is not null and c.phone_e164 = normalize_phone(v_phone, cc)) or (v_email is not null and c.email = v_email))
     order by c.created_at limit 1;
    if v_c is not null then n_dup := n_dup + 1; continue; end if;

    v_status := null; v_owner := null; v_media := null; v_project := null;
    if nullif(btrim(r->>'status'), '') is not null then
      select id into v_status from contact_statuses where account_id = v_acc and deleted_at is null and lower(name) = lower(btrim(r->>'status')) limit 1;
    end if;
    if nullif(btrim(r->>'owner'), '') is not null then
      select id into v_owner from users where account_id = v_acc and deleted_at is null
         and (lower(email) = lower(btrim(r->>'owner')) or lower(full_name) = lower(btrim(r->>'owner'))) limit 1;
    end if;
    if nullif(btrim(r->>'media'), '') is not null then
      select id into v_media from media_sources where account_id = v_acc and deleted_at is null and lower(name) = lower(btrim(r->>'media')) limit 1;
      if v_media is null then insert into media_sources(account_id, name) values (v_acc, btrim(r->>'media')) returning id into v_media; end if;
    end if;
    if nullif(btrim(r->>'project'), '') is not null then
      select id into v_project from projects where account_id = v_acc and deleted_at is null and lower(name) = lower(btrim(r->>'project')) limit 1;
    end if;
    begin v_at := nullif(btrim(r->>'date'), '')::timestamptz; exception when others then v_at := null; end;
    v_at := coalesce(v_at, now());

    insert into contacts(account_id, first_name, last_name, phone, phone2, email, city, notes, status_id, owner_id, registered_at, created_at)
    values (v_acc, v_first, v_last, v_phone, nullif(btrim(r->>'phone2'), ''), v_email, nullif(btrim(r->>'city'), ''), nullif(btrim(r->>'notes'), ''), v_status, v_owner, v_at, v_at)
    returning id into v_c;
    -- ליד היסטורי אחד, כדי שדוחות לפי מקור ותאריך יכללו את המיובאים. מסומן כטופל ולא מפעיל חלוקה.
    insert into leads(account_id, contact_id, media_id, project_id, rep_id, status, handled_at, created_at, custom)
    values (v_acc, v_c, v_media, v_project, v_owner, 'handled', v_at, v_at, '{"imported": true}');
    n_new := n_new + 1;
  end loop;
  return jsonb_build_object('created', n_new, 'duplicates', n_dup, 'skipped', n_bad);
end $$;
revoke execute on function import_contacts(jsonb) from public, anon;
grant execute on function import_contacts(jsonb) to authenticated;
