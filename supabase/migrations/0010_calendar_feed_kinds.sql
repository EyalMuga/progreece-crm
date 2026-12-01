-- סנכרון יומן: בחירה מה מסתנכרן (פגישות / משימות / שניהם). נשמר על הקישור, כך ששינוי לא מחייב להוסיף את היומן מחדש.
alter table calendar_feeds add column if not exists kinds text[] not null default '{meeting,task}';

create or replace function calendar_feed_kinds(p_kinds text[] default null) returns text[]
language plpgsql security definer set search_path = public as $$
declare v text[];
begin
  if current_account_id() is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_kinds is not null then
    if cardinality(p_kinds) = 0 or not (p_kinds <@ array['meeting','task']) then raise exception 'bad kinds' using errcode = '22023'; end if;
    update calendar_feeds set kinds = p_kinds where user_id = auth.uid();
  end if;
  select kinds into v from calendar_feeds where user_id = auth.uid();
  return coalesce(v, array['meeting','task']);
end $$;
revoke all on function calendar_feed_kinds(text[]) from public, anon;
grant execute on function calendar_feed_kinds(text[]) to authenticated;
