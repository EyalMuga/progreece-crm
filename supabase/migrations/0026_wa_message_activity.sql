-- ───────────── כל הודעת וואטסאפ נכנסת נרשמת גם ביומן הפעילות של המתעניין ─────────────
-- שורה מסוג "וואטסאפ" בהערות / פגישות / משימות, בזמן שההודעה נשלחה. גם הודעות שמגיעות מסנכרון ההיסטוריה,
-- וגם הודעות ממספר שמשויך לכרטיס רק אחר כך. הודעה נכנסת לא נחשבת טיפול בליד.

create unique index if not exists activities_wa_message on activities ((custom->>'wa_message_id')) where custom ? 'wa_message_id';

create or replace function tg_message_activity() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.channel <> 'whatsapp' or new.direction <> 'in' or new.contact_id is null or new.deleted_at is not null then return new; end if;
  if tg_op = 'UPDATE' and old.contact_id is not distinct from new.contact_id then return new; end if;
  insert into activities(account_id, contact_id, kind, subject, body, status, owner_id, start_at, completed_at, created_at, custom)
  select new.account_id, new.contact_id, 'whatsapp', 'הודעת וואטסאפ נכנסת',
         coalesce(nullif(btrim(new.body), ''),
                  case new.media_type when 'image' then '📷 תמונה' when 'video' then '🎥 סרטון' when 'audio' then '🎤 הודעה קולית'
                                      when 'document' then '📄 ' || coalesce(new.file_name, 'קובץ') when 'location' then '📍 מיקום'
                                      when 'contact' then '👤 איש קשר' else 'הודעה' end),
         'done', c.owner_id, new.created_at, new.created_at, new.created_at,
         jsonb_build_object('wa_message_id', new.id::text)
    from contacts c where c.id = new.contact_id
  on conflict do nothing;
  return new;
end $$;

create or replace trigger messages_activity after insert or update of contact_id on messages for each row execute function tg_message_activity();

-- פעילות שנרשמה בזמן שעבר (הודעה מההיסטוריה) לא מקפיצה את "פעילות אחרונה" להיום,
-- והודעה נכנסת לא מסמנת את הליד כמטופל
create or replace function tg_activity_touch() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.contact_id is null then return new; end if;
  update contacts set last_activity_at = greatest(coalesce(last_activity_at, '-infinity'::timestamptz), least(now(), coalesce(new.created_at, now())))
   where id = new.contact_id;
  if new.kind <> 'lead' and coalesce(new.custom->>'auto', '') <> 'true' and not (new.custom ? 'wa_message_id') then
    update leads set first_action_at = coalesce(first_action_at, now()),
                     handled_at = coalesce(handled_at, now()),
                     status = case when status = 'new' then 'handled' else status end
     where contact_id = new.contact_id and first_action_at is null and deleted_at is null;
  end if;
  return new;
end $$;

-- הודעות שכבר נכנסו
insert into activities(account_id, contact_id, kind, subject, body, status, owner_id, start_at, completed_at, created_at, custom)
select m.account_id, m.contact_id, 'whatsapp', 'הודעת וואטסאפ נכנסת',
       coalesce(nullif(btrim(m.body), ''), case m.media_type when 'image' then '📷 תמונה' when 'video' then '🎥 סרטון' when 'audio' then '🎤 הודעה קולית'
                                                           when 'document' then '📄 ' || coalesce(m.file_name, 'קובץ') when 'location' then '📍 מיקום'
                                                           when 'contact' then '👤 איש קשר' else 'הודעה' end),
       'done', c.owner_id, m.created_at, m.created_at, m.created_at, jsonb_build_object('wa_message_id', m.id::text)
  from messages m join contacts c on c.id = m.contact_id
 where m.channel = 'whatsapp' and m.direction = 'in' and m.deleted_at is null
on conflict do nothing;
