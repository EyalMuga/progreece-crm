-- מיון רשימת המתעניינים לפי הליד האחרון שנכנס
alter table contacts add column if not exists last_lead_at timestamptz;
create index if not exists contacts_last_lead on contacts(account_id, last_lead_at desc nulls last);
update contacts c set last_lead_at = x.m from (select contact_id, max(created_at) m from leads where deleted_at is null group by contact_id) x where x.contact_id = c.id and c.last_lead_at is distinct from x.m;
create or replace function tg_lead_touch_contact() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update contacts set last_lead_at = greatest(coalesce(last_lead_at, new.created_at), new.created_at) where id = new.contact_id and (last_lead_at is null or last_lead_at < new.created_at);
  return new;
end $$;
drop trigger if exists leads_touch_contact on leads;
create trigger leads_touch_contact after insert on leads for each row execute function tg_lead_touch_contact();
