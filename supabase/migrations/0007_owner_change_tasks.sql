-- החלפת איש המכירות של מתעניין מעבירה אליו את המשימות והפגישות הפתוחות של הנציג הקודם
create or replace function tg_contact_owner_tasks() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.owner_id is not null and new.owner_id is distinct from old.owner_id then
    update activities set owner_id = new.owner_id, participants = array_remove(participants, new.owner_id)
     where contact_id = new.id and deleted_at is null and status = 'open' and kind in ('task', 'meeting')
       and owner_id is not distinct from old.owner_id;
  end if;
  return new;
end $$;
drop trigger if exists contacts_owner_tasks on contacts;
create trigger contacts_owner_tasks after update of owner_id on contacts for each row execute function tg_contact_owner_tasks();
