-- דירוג לידים לפי כללים (בלי AI) והצעת הצעד הבא לכל מתעניין.
-- ציון 0-100 מורכב מטריות הליד, מעורבות, התקדמות במכירה ואיכות מקור ההגעה, פחות "אין מענה" וחוסר פעילות.
-- כל רכיב חוזר ב-reasons, כדי שהנציג יראה למה הציון כזה.
create or replace function contact_scores(p_ids uuid[])
returns table(contact_id uuid, score int, tier text, action_code text, action_text text, suggest_subject text, suggest_days int, reasons jsonb)
language sql stable security definer set search_path = public as $$
  with acc as (select current_account_id() id),
  -- שיעור הסגירה של כל מקור הגעה בחשבון, מול הממוצע
  media as (
    select l.media_id, count(distinct l.contact_id) n,
           count(distinct l.contact_id) filter (where exists (select 1 from opportunities o where o.contact_id = l.contact_id and o.status = 'won' and o.deleted_at is null))::numeric
             / nullif(count(distinct l.contact_id), 0) rate
      from leads l, acc where l.account_id = acc.id and l.deleted_at is null and l.media_id is not null
     group by l.media_id
  ),
  avg_rate as (select coalesce(sum(rate * n) / nullif(sum(n), 0), 0) r from media),
  f as (
    select c.id, c.not_relevant,
      (select max(l.created_at) from leads l where l.contact_id = c.id and l.deleted_at is null) last_lead,
      (select count(*) from leads l where l.contact_id = c.id and l.deleted_at is null) leads_n,
      (select count(*) from leads l where l.contact_id = c.id and l.deleted_at is null and l.status = 'new') new_n,
      (select l.media_id from leads l where l.contact_id = c.id and l.deleted_at is null order by l.created_at desc limit 1) media_id,
      (select count(*) from activities a where a.contact_id = c.id and a.deleted_at is null and a.kind = 'meeting' and a.status = 'done') meet_done,
      (select max(coalesce(a.start_at, a.created_at)) from activities a where a.contact_id = c.id and a.deleted_at is null and a.kind = 'meeting' and a.status = 'done') last_meet,
      (select min(a.start_at) from activities a where a.contact_id = c.id and a.deleted_at is null and a.kind in ('task','meeting') and a.status = 'open' and a.start_at >= now()) next_open,
      (select a.subject from activities a where a.contact_id = c.id and a.deleted_at is null and a.kind in ('task','meeting') and a.status = 'open' and a.start_at >= now() order by a.start_at limit 1) next_subject,
      exists (select 1 from activities a where a.contact_id = c.id and a.deleted_at is null and a.kind = 'meeting' and a.status = 'open' and a.start_at >= now()) meet_future,
      (select count(*) from activities a where a.contact_id = c.id and a.deleted_at is null and a.kind in ('task','meeting') and a.status = 'open' and a.start_at < now()) overdue_n,
      (select max(a.created_at) from activities a where a.contact_id = c.id and a.deleted_at is null and coalesce(a.custom->>'auto', '') = '' and a.kind in ('note','call','meeting','task','whatsapp','email','sms')) last_act,
      -- "אין מענה" ברצף: כמה שיחות אחרונות בלי מענה מאז המגע האחרון שכן הצליח
      (select count(*) from activities a where a.contact_id = c.id and a.deleted_at is null and a.kind = 'call' and a.subject = 'אין מענה'
          and a.created_at > coalesce((select max(b.created_at) from activities b where b.contact_id = c.id and b.deleted_at is null
                                         and ((b.kind = 'call' and b.subject is distinct from 'אין מענה') or (b.kind = 'meeting' and b.status = 'done'))), '-infinity')) noans,
      exists (select 1 from opportunities o where o.contact_id = c.id and o.deleted_at is null and o.status = 'open') opp_open,
      (select min(o.created_at) from opportunities o where o.contact_id = c.id and o.deleted_at is null and o.status = 'open') opp_since,
      exists (select 1 from opportunities o where o.contact_id = c.id and o.deleted_at is null and o.status = 'won') opp_won
    from contacts c, acc
   where c.id = any(p_ids) and c.account_id = acc.id and c.deleted_at is null and can_access_contact(c.id)
  ),
  p as (
    select f.*, greatest(f.last_lead, f.last_act) last_touch,
      case when f.last_lead is null then 0 when f.last_lead > now() - interval '1 day' then 25 when f.last_lead > now() - interval '3 days' then 20
           when f.last_lead > now() - interval '7 days' then 14 when f.last_lead > now() - interval '30 days' then 7 when f.last_lead > now() - interval '90 days' then 2 else 0 end p_fresh,
      case when f.leads_n >= 3 then 12 when f.leads_n = 2 then 8 else 0 end p_repeat,
      case when f.meet_done >= 2 then 22 when f.meet_done = 1 then 15 else 0 end p_meet,
      case when f.meet_future then 12 else 0 end p_meet_future,
      case when f.opp_open then 15 else 0 end p_opp,
      case when f.opp_won then 10 else 0 end p_won,
      case when m.n >= 20 and m.rate >= 2 * (select r from avg_rate) and m.rate > 0 then 8 when m.n >= 20 and m.rate >= (select r from avg_rate) and m.rate > 0 then 4 else 0 end p_media,
      case when f.noans >= 3 then -12 when f.noans = 2 then -6 else 0 end p_noans
    from f left join media m on m.media_id = f.media_id
  ),
  s as (
    select p.*,
      case when p.last_touch is null or p.last_touch < now() - interval '90 days' then -20 when p.last_touch < now() - interval '30 days' then -10 else 0 end p_idle
    from p
  )
  select s.id,
    case when s.not_relevant then 0 else greatest(0, least(100, 20 + p_fresh + p_repeat + p_meet + p_meet_future + p_opp + p_won + p_media + p_noans + p_idle)) end,
    case when s.not_relevant then 'none'
         when 20 + p_fresh + p_repeat + p_meet + p_meet_future + p_opp + p_won + p_media + p_noans + p_idle >= 65 then 'hot'
         when 20 + p_fresh + p_repeat + p_meet + p_meet_future + p_opp + p_won + p_media + p_noans + p_idle >= 40 then 'warm' else 'cold' end,
    a.code, a.txt, a.subj, a.days,
    (select coalesce(jsonb_agg(jsonb_build_object('t', t, 'p', pts)) filter (where pts <> 0), '[]'::jsonb) from (values
      ('ליד טרי', p_fresh), ('השאיר פרטים כמה פעמים', p_repeat), ('היה בפגישה', p_meet), ('פגישה קבועה', p_meet_future),
      ('הזדמנות מכירה פתוחה', p_opp), ('כבר רכש', p_won), ('מקור הגעה שמביא עסקאות', p_media), ('אין מענה ברצף', p_noans), ('זמן רב בלי פעילות', p_idle)) v(t, pts))
  from s cross join lateral (
    select * from (values
      (1, s.not_relevant, 'none', null::text, null::text, null::int),
      (2, s.new_n > 0, 'call_now', 'ליד חדש שלא טופל: להתקשר עכשיו', 'להתקשר לליד חדש', 0),
      (3, s.overdue_n > 0, 'overdue', 'יש משימה באיחור: לטפל בה או לדחות', null, null),
      (4, s.next_open is not null, 'waiting', 'ממתין למשימה שנקבעה' || coalesce(': ' || nullif(s.next_subject, ''), ''), null, null),
      (5, s.opp_open and s.opp_since < now() - interval '10 days' and coalesce(s.last_act, '-infinity') < now() - interval '7 days', 'check_offer', 'הצעת מחיר פתוחה מעל 10 ימים: לבדוק החלטה', 'לבדוק החלטה על הצעת המחיר', 1),
      (6, s.last_meet is not null and s.last_meet > now() - interval '14 days' and coalesce(s.last_act, s.last_meet) <= s.last_meet + interval '1 hour', 'after_meeting', 'היה בפגישה ואין המשך: פולואפ אחרי פגישה', 'פולואפ אחרי פגישה', 1),
      (7, s.noans >= 3, 'whatsapp', 'לא ענה 3 פעמים: לשלוח וואטסאפ במקום להתקשר', 'לשלוח וואטסאפ (לא ענה לטלפון)', 0),
      (8, s.noans between 1 and 2, 'retry', 'לא ענה: לנסות שוב', 'לא ענה: לנסות להתקשר שוב', 1),
      (9, s.last_touch is null or s.last_touch < now() - interval '30 days', 'revive', 'אין פעילות מעל חודש: ליצור קשר מחדש או לסמן לא רלוונטי', 'ליצור קשר מחדש', 1),
      (10, true, 'set_next', 'אין צעד הבא: לקבוע משימה', 'משימת המשך', 1)
    ) r(ord, hit, code, txt, subj, days) where hit order by ord limit 1
  ) a
$$;
revoke execute on function contact_scores(uuid[]) from public, anon;
grant execute on function contact_scores(uuid[]) to authenticated;
