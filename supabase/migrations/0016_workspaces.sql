-- פרויקט כסביבת עבודה: מקור לידים ומתעניינים נפרד (למשל "Greece Leads"), להבדיל מבניין / נכס במלאי.
-- רק סביבות עבודה מופיעות בבורר שבסרגל העליון. בניינים נשארים במלאי ובעסקאות.
alter table projects add column if not exists is_workspace boolean not null default false;

-- משתמש שמוגבל לפרויקטים מסוימים: רואה רק לידים ומתעניינים של הפרויקטים האלה (ומה ששויך אליו אישית).
alter table users add column if not exists project_scope uuid[] not null default '{}';

create or replace function project_hidden(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not is_manager() and (
    -- פרויקט נפרד: רק הצוות שלו
    coalesce((select p.separate_leads and not (auth.uid() = any(p.team_ids)) from projects p where p.id = pid and p.account_id = current_account_id()), false)
    -- משתמש מוגבל: כל מה שמחוץ לפרויקטים שלו, כולל לידים בלי פרויקט
    or coalesce((select cardinality(u.project_scope) > 0 and (pid is null or not (pid = any(u.project_scope))) from users u where u.id = auth.uid()), false)
  )
$$;

-- רק אדמין משנה תפקיד, חסימה או הגבלת פרויקטים
create or replace function tg_users_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_admin()
     and (new.role is distinct from old.role or new.is_active is distinct from old.is_active or new.project_scope is distinct from old.project_scope) then
    raise exception 'only admin can change role, active flag or project scope';
  end if;
  return new;
end $$;
revoke execute on function tg_users_guard() from public, anon, authenticated;
