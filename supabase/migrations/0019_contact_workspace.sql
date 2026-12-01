-- הפרדה מלאה בין סביבות עבודה: כל מתעניין שייך לסביבה אחת (או לראשית, כשהשדה ריק),
-- והמשימות, הפגישות, הלידים וההזדמנויות שלו מוצגים רק בה.
alter table contacts add column if not exists workspace_id uuid references projects(id);
create index if not exists contacts_workspace on contacts(account_id, workspace_id);

-- מתעניין חדש שהליד הראשון שלו הגיע לסביבת עבודה משויך אליה. מתעניין שכבר קיים נשאר במקומו.
create or replace function tg_lead_workspace() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.project_id is not null and exists (select 1 from projects p where p.id = new.project_id and p.is_workspace) then
    update contacts c set workspace_id = new.project_id
     where c.id = new.contact_id and c.workspace_id is null
       and not exists (select 1 from leads l where l.contact_id = c.id and l.id <> new.id and l.deleted_at is null);
  end if;
  return new;
end $$;
drop trigger if exists leads_workspace on leads;
create trigger leads_workspace after insert on leads for each row execute function tg_lead_workspace();
revoke execute on function tg_lead_workspace() from public, anon, authenticated;

-- הסביבה של המתעניין זמינה בתצוגות הלידים וההזדמנויות (עמודה נוספת בסוף, בלי לשנות את הקיימות)
do $$
declare v text; d text;
begin
  foreach v in array array['leads_view', 'opportunities_view'] loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = v and column_name = 'contact_workspace_id') then
      d := rtrim(pg_get_viewdef(('public.' || v)::regclass, true), E'; \n');
      d := regexp_replace(d, E'\\n\\s+FROM ', E',\n    c.workspace_id AS contact_workspace_id\n   FROM ');
      execute format('create or replace view public.%I with (security_invoker = true) as %s', v, d);
    end if;
  end loop;
end $$;

-- גרף הלידים בדף הבית לפי סביבה: p_workspace ריק = הכול, 'main' = הראשית, אחרת מזהה הסביבה
drop function if exists leads_by_day(timestamptz, timestamptz, uuid);
create or replace function leads_by_day(p_from timestamptz, p_to timestamptz, p_workspace text default null)
returns table(day date, media_id uuid, leads int)
language sql stable set search_path = public as $$
  select (l.created_at at time zone coalesce((select timezone from accounts where id = current_account_id()), 'Asia/Jerusalem'))::date, l.media_id, count(*)::int
    from leads l join contacts c on c.id = l.contact_id
   where l.account_id = current_account_id() and l.deleted_at is null and c.deleted_at is null
     and l.created_at >= p_from and l.created_at <= p_to
     and (coalesce(p_workspace, '') = '' or (p_workspace = 'main' and c.workspace_id is null) or c.workspace_id::text = p_workspace)
   group by 1, 2
$$;
revoke execute on function leads_by_day(timestamptz, timestamptz, text) from public, anon;
grant execute on function leads_by_day(timestamptz, timestamptz, text) to authenticated;
