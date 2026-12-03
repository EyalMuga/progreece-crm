-- טיוטה (ענף inventory-draft): דף זמינות למשקיעים. קישור לקריאה בלבד, בלי כניסה למערכת.
-- קישור כללי לפרויקט (contact_id ריק) או קישור אישי ללקוח: אז כל צפייה נרשמת בכרטיס שלו.
create table if not exists share_links (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  project_id uuid not null references projects(id),
  contact_id uuid references contacts(id),
  token text not null unique default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  show_prices boolean not null default true,
  -- קישור אישי מפגישה או מהצעת מחיר: הדירות שנבחרו ללקוח, מחיר/צפי שכירות שסוכמו לכל דירה, ופרמטרי חישוב שהותאמו לו
  unit_ids uuid[] not null default '{}',
  overrides jsonb not null default '{}'::jsonb,
  calc jsonb,
  views int not null default 0,
  last_viewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references users(id),
  deleted_at timestamptz
);
create index if not exists share_links_project on share_links(project_id);
create index if not exists share_links_contact on share_links(contact_id);
create trigger share_links_defaults before insert or update on share_links for each row execute function tg_defaults();
alter table share_links enable row level security;
create policy share_links_select on share_links for select to authenticated using (account_id = (select current_account_id()));
create policy share_links_insert on share_links for insert to authenticated with check (account_id = (select current_account_id()));
create policy share_links_update on share_links for update to authenticated using (account_id = (select current_account_id())) with check (account_id = (select current_account_id()));

-- הדף הציבורי: מחזיר את הפרויקט, הדירות (בלי מחירים אם הקישור הוגדר כך), תוכניות הקומה ופרטי איש הקשר.
-- כל פתיחה סופרת צפייה; בקישור אישי נרשמת הערה בכרטיס הלקוח (לכל היותר פעם ב-6 שעות).
create or replace function share_view(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare l share_links; p projects; a accounts; u users; c contacts; v jsonb;
begin
  if p_token is null or length(p_token) < 32 then return null; end if;
  select * into l from share_links where token = p_token and deleted_at is null;
  if l.id is null then return null; end if;
  select * into p from projects where id = l.project_id and account_id = l.account_id and deleted_at is null;
  if p.id is null then return null; end if;
  select * into a from accounts where id = l.account_id;
  select * into u from users where id = l.created_by;
  select * into c from contacts where id = l.contact_id;

  if l.contact_id is not null and (l.last_viewed_at is null or l.last_viewed_at < now() - interval '6 hours') then
    insert into activities(account_id, contact_id, kind, subject, body, owner_id, status, created_by, start_at, custom)
    values (l.account_id, l.contact_id, 'note', 'צפה בדף הזמינות', 'פתח את דף הזמינות של ' || p.name, l.created_by, 'done', l.created_by, now(),
            jsonb_build_object('auto', 'true', 'share_link', l.id));
  end if;
  update share_links set views = views + 1, last_viewed_at = now() where id = l.id;

  select jsonb_build_object(
    'project', jsonb_build_object('name', p.name, 'city', p.city, 'description', p.description),
    'company', jsonb_build_object('name', a.name, 'logo_url', a.logo_url),
    -- הוואטסאפ של איש המכירות; אם לא הוגדר לו טלפון, המספר של החברה
    'agent', jsonb_build_object('name', coalesce(u.full_name, a.name), 'phone', coalesce(nullif(u.phone, ''), (select w.phone from wa_connections w where w.account_id = l.account_id))),
    'show_prices', l.show_prices,
    'client', case when c.id is null then null else jsonb_build_object('first_name', c.first_name) end,
    'picked', to_jsonb(l.unit_ids),
    'mine', coalesce((select jsonb_agg(o.unit_id) from opportunities o where o.contact_id = l.contact_id and o.account_id = l.account_id and o.unit_id is not null and o.deleted_at is null and o.status in ('open', 'won')), '[]'::jsonb),
    'calc', coalesce(l.calc, nullif(p.calc, '{}'::jsonb), a.settings -> 'calc'),
    'units', coalesce((select jsonb_agg(jsonb_build_object(
        'id', x.id, 'unit_number', x.unit_number, 'building', x.building, 'floor', x.floor, 'unit_type', x.unit_type, 'rooms', x.rooms,
        'sqm', x.sqm, 'net_sqm', x.net_sqm, 'balcony_sqm', x.balcony_sqm, 'status', x.status, 'plan_url', x.plan_url,
        -- מחיר וצפי שכירות: מה שסוכם עם הלקוח הזה, אחרת מהמלאי
        'list_price', case when l.show_prices then coalesce((l.overrides -> x.id::text ->> 'list_price')::numeric, x.list_price) end,
        'rent', case when l.show_prices then coalesce(l.overrides -> x.id::text -> 'rent', x.rent) else '{}'::jsonb end) order by x.building, x.floor, x.unit_number)
      from units x where x.project_id = p.id and x.account_id = l.account_id and x.deleted_at is null), '[]'::jsonb),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'building', f.building, 'name', f.name, 'image_url', f.image_url, 'floors', f.floors, 'areas', f.areas))
      from floor_plans f where f.project_id = p.id and f.account_id = l.account_id and f.deleted_at is null), '[]'::jsonb)
  ) into v;
  return v;
end $$;
revoke execute on function share_view(text) from public;
grant execute on function share_view(text) to anon, authenticated;

-- בקשת שריון מהדף (רק בקישור אישי, כי צריך לדעת מי ביקש): משימה דחופה לנציג ששלח את הקישור, עם הדירה.
-- לחיצה חוזרת על אותה דירה בתוך שעה לא פותחת משימה נוספת.
create or replace function share_request(p_token text, p_unit uuid, p_note text default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare l share_links; x units; p projects;
begin
  if p_token is null or length(p_token) < 32 then return false; end if;
  select * into l from share_links where token = p_token and deleted_at is null;
  if l.id is null or l.contact_id is null then return false; end if;
  select * into x from units where id = p_unit and project_id = l.project_id and account_id = l.account_id and deleted_at is null;
  if x.id is null then return false; end if;
  select * into p from projects where id = l.project_id;
  if exists (select 1 from activities where contact_id = l.contact_id and custom ->> 'share_request' = x.id::text and created_at > now() - interval '1 hour') then return true; end if;
  insert into activities(account_id, contact_id, kind, subject, body, owner_id, status, priority, created_by, start_at, end_at, unit_id, custom)
  values (l.account_id, l.contact_id, 'task', 'הלקוח ביקש לשריין את דירה ' || x.unit_number,
          'בקשה מדף הזמינות של ' || p.name || coalesce(': ' || nullif(left(btrim(p_note), 500), ''), ''),
          l.created_by, 'open', 'high', l.created_by, now(), now() + interval '30 minutes', x.id,
          jsonb_build_object('share_request', x.id, 'share_link', l.id));
  return true;
end $$;
revoke execute on function share_request(text, uuid, text) from public;
grant execute on function share_request(text, uuid, text) to anon, authenticated;
