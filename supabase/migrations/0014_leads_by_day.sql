-- לידים לפי יום ומקור הגעה, לגרף שבדף הבית. רץ בהרשאות המשתמש, כך שכל אחד רואה רק את הלידים שמותר לו.
create or replace function leads_by_day(p_from timestamptz, p_to timestamptz, p_project uuid default null)
returns table(day date, media_id uuid, leads int)
language sql stable set search_path = public as $$
  select (l.created_at at time zone coalesce((select timezone from accounts where id = current_account_id()), 'Asia/Jerusalem'))::date, l.media_id, count(*)::int
    from leads l
   where l.account_id = current_account_id() and l.deleted_at is null
     and l.created_at >= p_from and l.created_at <= p_to
     and (p_project is null or l.project_id = p_project)
   group by 1, 2
$$;
revoke execute on function leads_by_day(timestamptz, timestamptz, uuid) from public, anon;
grant execute on function leads_by_day(timestamptz, timestamptz, uuid) to authenticated;
