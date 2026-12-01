-- זמני המרה: לכל מתעניין שהגיע לפגישה ראשונה או רכש בתקופה, מתי נכנס למערכת, מתי נפגש לראשונה ומתי רכש,
-- וכמה פגישות ופניות היו בדרך. ההתפלגויות מחושבות בצד הלקוח, כדי שאפשר יהיה לפתוח כל עמודה ולראות מי בה.
create or replace function conversion_times(p_from timestamptz, p_to timestamptz, p_workspace text default null, p_reps uuid[] default null)
returns jsonb language sql stable set search_path = public as $$
  with l as (
    select contact_id, min(created_at) first_lead, (array_agg(media_id order by created_at))[1] media_id
      from leads where account_id = current_account_id() and deleted_at is null group by 1
  ), m as (
    select contact_id, min(start_at) first_meet
      from activities where account_id = current_account_id() and deleted_at is null and kind = 'meeting'
       and status <> 'cancelled' and contact_id is not null and start_at <= now() group by 1
  ), w as (
    select contact_id, min(coalesce(closed_at, created_at)) first_won, count(*) deals,
           sum(coalesce(price, 0) - coalesce(discount, 0)) won_value, (array_agg(currency order by coalesce(closed_at, created_at)))[1] currency
      from opportunities where account_id = current_account_id() and deleted_at is null and status = 'won' group by 1
  ), x as (
    select c.id, c.full_name, c.phone, c.owner_id, l.media_id, least(c.created_at, l.first_lead) entered, m.first_meet, w.first_won, w.deals, w.won_value, w.currency
      from contacts c left join l on l.contact_id = c.id left join m on m.contact_id = c.id left join w on w.contact_id = c.id
     where c.account_id = current_account_id() and c.deleted_at is null
       and (coalesce(p_workspace, '') = '' or (p_workspace = 'main' and c.workspace_id is null) or c.workspace_id::text = p_workspace)
       and (p_reps is null or c.owner_id = any(p_reps))
       and ((m.first_meet >= p_from and m.first_meet <= p_to) or (w.first_won >= p_from and w.first_won <= p_to))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', x.id, 'name', x.full_name, 'phone', x.phone, 'owner_id', x.owner_id, 'media_id', x.media_id,
    'entered', x.entered, 'first_meet', x.first_meet, 'first_won', x.first_won, 'deals', coalesce(x.deals, 0), 'won_value', x.won_value, 'currency', x.currency,
    -- פגישות שהתקיימו עד הרכישה (או עד היום, אם עוד לא רכש)
    'meets', (select count(*) from activities a where a.contact_id = x.id and a.deleted_at is null and a.kind = 'meeting' and a.status <> 'cancelled'
               and a.start_at <= coalesce(x.first_won, now())),
    -- כמה פעמים השאיר פרטים עד הפגישה הראשונה, ועד הרכישה
    'leads_to_meet', (select count(*) from leads z where z.contact_id = x.id and z.deleted_at is null and z.created_at <= x.first_meet),
    'leads_to_won', (select count(*) from leads z where z.contact_id = x.id and z.deleted_at is null and z.created_at <= x.first_won)
  )), '[]'::jsonb) from x
$$;
revoke execute on function conversion_times(timestamptz, timestamptz, text, uuid[]) from public, anon;
grant execute on function conversion_times(timestamptz, timestamptz, text, uuid[]) to authenticated;
