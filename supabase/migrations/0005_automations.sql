-- אוטומציות לחשבון: משימות המשך אוטומטיות והתראת ליד שלא טופל (כבויה כברירת מחדל)
alter table accounts add column if not exists settings jsonb not null default '{}';

create or replace function tg_activity_followup() returns trigger
language plpgsql security definer set search_path = public as $$
declare cfg jsonb; d int; subj text; at timestamptz; tz text;
begin
  if new.contact_id is null or new.legacy_id is not null or coalesce(new.custom->>'auto', '') = 'followup' then return new; end if;
  select coalesce(settings, '{}'), timezone into cfg, tz from accounts where id = new.account_id;
  if tg_op = 'INSERT' and new.kind = 'call' and new.subject = 'אין מענה' and coalesce((cfg->'followup_noanswer'->>'on')::boolean, true) then
    d := greatest(1, coalesce((cfg->'followup_noanswer'->>'days')::int, 1)); subj := 'לא ענה: לנסות שוב';
  elsif new.kind = 'meeting' and new.status = 'done' and (tg_op = 'INSERT' or old.status is distinct from 'done') and coalesce((cfg->'followup_meeting'->>'on')::boolean, true) then
    d := greatest(1, coalesce((cfg->'followup_meeting'->>'days')::int, 2)); subj := 'פולואפ אחרי פגישה';
  else return new; end if;
  -- אם כבר יש למתעניין משימה או פגישה פתוחה בעתיד, לא מוסיפים עוד אחת
  if exists (select 1 from activities a where a.contact_id = new.contact_id and a.id <> new.id and a.deleted_at is null and a.status = 'open' and a.kind in ('task', 'meeting') and a.start_at > now()) then return new; end if;
  at := ((now() at time zone tz)::date + d + time '10:00') at time zone tz;
  while extract(dow from at at time zone tz) in (5, 6) loop at := at + interval '1 day'; end loop;  -- לא בשישי ושבת
  insert into activities(account_id, contact_id, kind, subject, status, owner_id, start_at, end_at, custom, created_by)
  values (new.account_id, new.contact_id, 'task', subj, 'open', coalesce(new.owner_id, new.created_by), at, at + interval '30 minutes', '{"auto":"followup"}', new.created_by);
  return new;
end $$;
drop trigger if exists activities_followup on activities;
create trigger activities_followup after insert or update of status on activities for each row execute function tg_activity_followup();
