-- ייצוא מודולרי: רשימת מתעניינים לפי תנאים (כמה לידים, כמה פגישות, רכשו או לא ועוד). רץ בהרשאות הקורא (RLS חל).
create or replace function contact_segment(p jsonb) returns table(
  id uuid, full_name text, phone text, phone_work text, email text, city text, status_name text, owner_name text, sources text,
  leads_count int, meetings_count int, meetings_done int, purchases int, purchases_sum numeric, open_opps int,
  first_lead_at timestamptz, last_lead_at timestamptz, last_meeting_at timestamptz, last_activity_at timestamptz,
  not_relevant boolean, objections text, notes text)
language sql stable set search_path = public as $$
  with l as (
    select l.contact_id, count(*)::int n, min(l.created_at) first_at, max(l.created_at) last_at,
           string_agg(distinct m.name, ', ') srcs, array_agg(distinct l.media_id) media_ids, array_agg(distinct l.project_id) project_ids
      from leads l left join media_sources m on m.id = l.media_id where l.deleted_at is null group by l.contact_id
  ), a as (
    select x.contact_id, count(*) filter (where x.kind = 'meeting' and x.status <> 'cancelled')::int meets,
           count(*) filter (where x.kind = 'meeting' and x.status = 'done')::int done,
           max(x.start_at) filter (where x.kind = 'meeting' and x.status <> 'cancelled') last_meet
      from activities x where x.deleted_at is null and x.contact_id is not null group by x.contact_id
  ), o as (
    select x.contact_id, count(*) filter (where x.status = 'won')::int won, coalesce(sum(coalesce(x.price, 0) - coalesce(x.discount, 0)) filter (where x.status = 'won'), 0) won_sum,
           count(*) filter (where x.status = 'open')::int opn
      from opportunities x where x.deleted_at is null group by x.contact_id
  )
  select c.id, c.full_name, c.phone, c.phone_work, c.email, c.city, s.name, u.full_name,
         coalesce(l.srcs, nullif(c.custom->>'bmby_media', '')), coalesce(l.n, 0), coalesce(a.meets, 0), coalesce(a.done, 0),
         coalesce(o.won, 0), coalesce(o.won_sum, 0), coalesce(o.opn, 0), l.first_at, l.last_at, a.last_meet, c.last_activity_at,
         c.not_relevant, c.objections, c.notes
    from contacts c
    left join l on l.contact_id = c.id left join a on a.contact_id = c.id left join o on o.contact_id = c.id
    left join contact_statuses s on s.id = c.status_id left join users u on u.id = c.owner_id
   where c.deleted_at is null
     and coalesce(l.n, 0) >= coalesce((p->>'min_leads')::int, 0)
     and (p->>'max_leads' is null or coalesce(l.n, 0) <= (p->>'max_leads')::int)
     and (case when coalesce((p->>'meetings_done_only')::boolean, false) then coalesce(a.done, 0) else coalesce(a.meets, 0) end) >= coalesce((p->>'min_meetings')::int, 0)
     and (p->>'max_meetings' is null or (case when coalesce((p->>'meetings_done_only')::boolean, false) then coalesce(a.done, 0) else coalesce(a.meets, 0) end) <= (p->>'max_meetings')::int)
     and (coalesce(p->>'purchased', 'any') = 'any' or (p->>'purchased' = 'yes') = (coalesce(o.won, 0) > 0))
     and (coalesce(p->>'open_opp', 'any') = 'any' or (p->>'open_opp' = 'yes') = (coalesce(o.opn, 0) > 0))
     and (coalesce(p->>'relevant', 'any') = 'any' or (p->>'relevant' = 'yes') = (not c.not_relevant))
     and (p->'status_ids' is null or jsonb_array_length(p->'status_ids') = 0 or c.status_id::text in (select jsonb_array_elements_text(p->'status_ids')))
     and (p->'owner_ids' is null or jsonb_array_length(p->'owner_ids') = 0 or c.owner_id::text in (select jsonb_array_elements_text(p->'owner_ids')))
     and (p->'media_ids' is null or jsonb_array_length(p->'media_ids') = 0 or exists (select 1 from unnest(l.media_ids) x where x::text in (select jsonb_array_elements_text(p->'media_ids'))))
     and (coalesce(p->>'project_id', '') = '' or (p->>'project_id')::uuid = any(l.project_ids) or exists (select 1 from opportunities oo where oo.contact_id = c.id and oo.project_id = (p->>'project_id')::uuid))
     and (coalesce(p->>'lead_from', '') = '' or l.last_at >= (p->>'lead_from')::timestamptz)
     and (coalesce(p->>'lead_to', '') = '' or l.last_at <= (p->>'lead_to')::timestamptz)
     and (coalesce(p->>'idle_days', '') = '' or coalesce(c.last_activity_at, c.created_at) < now() - ((p->>'idle_days')::int || ' days')::interval)
   order by l.last_at desc nulls last, c.created_at desc
   limit 10000
$$;
grant execute on function contact_segment(jsonb) to authenticated;
