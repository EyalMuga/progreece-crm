-- מחיקת הזדמנות מכירה / הצעת מחיר משחררת את היחידה, אלא אם יש עליה הזדמנות חיה אחרת (פתוחה או שנסגרה).
create or replace function tg_opportunity_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_status text;
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    new.closed_at := case when new.status = 'open' then null else now() end;
  end if;
  if tg_op = 'INSERT' and new.status <> 'open' and new.closed_at is null then new.closed_at := now(); end if;
  if new.unit_id is not null then
    v_status := case when new.deleted_at is not null then 'available' else case new.status when 'won' then 'sold' when 'open' then 'reserved' else 'available' end end;
    -- יחידה לא חוזרת למלאי כשהזדמנות אחרת עדיין מחזיקה בה
    if v_status = 'available' then
      select case when bool_or(o.status = 'won') then 'sold' when bool_or(o.status = 'open') then 'reserved' else 'available' end into v_status
        from opportunities o
       where o.unit_id = new.unit_id and o.account_id = new.account_id and o.deleted_at is null and o.id is distinct from new.id and o.status in ('won', 'open');
      v_status := coalesce(v_status, 'available');
    end if;
    update units set status = v_status where id = new.unit_id and account_id = new.account_id and status is distinct from v_status;
  end if;
  if tg_op = 'UPDATE' and old.unit_id is not null and old.unit_id is distinct from new.unit_id then
    update units set status = 'available' where id = old.unit_id and account_id = new.account_id;
  end if;
  return new;
end $$;
revoke execute on function tg_opportunity_sync() from public, anon, authenticated;
