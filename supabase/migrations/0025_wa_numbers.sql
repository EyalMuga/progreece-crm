-- ───────────────────────── כמה מספרי וואטסאפ לחברה ─────────────────────────
-- המספר של החברה (user_id ריק) ומספר אישי לכל איש מכירות, כולם תחת אותה חברה ובאותו שרת וואטסאפ.
-- כל הצוות רואה את כל השיחות; ליד ממספר חדש שכותב למספר אישי משויך לבעל המספר.

alter table wa_connections add column if not exists id uuid not null default gen_random_uuid();
alter table wa_connections add column if not exists user_id uuid references users(id);   -- ריק = המספר של החברה
alter table wa_connections add column if not exists label text;

-- המפתח עובר מ"חשבון" למזהה החיבור, כדי שיהיו כמה חיבורים לחשבון
do $$ begin
  if exists (select 1 from pg_constraint where conrelid = 'wa_connections'::regclass and contype = 'p'
              and pg_get_constraintdef(oid) = 'PRIMARY KEY (account_id)') then
    alter table wa_connections drop constraint wa_connections_pkey;
    alter table wa_connections add primary key (id);
  end if;
end $$;
-- מספר אחד של החברה ומספר אחד לכל משתמש
create unique index if not exists wa_connections_owner on wa_connections(account_id, coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- מאיזה מספר נשלחה או התקבלה כל הודעה
alter table messages add column if not exists wa_connection_id uuid references wa_connections(id) on delete set null;
update messages m set wa_connection_id = w.id
  from wa_connections w
 where m.channel = 'whatsapp' and m.wa_connection_id is null and w.account_id = m.account_id and w.user_id is null;

-- מצב החיבורים לאפליקציה, בלי טוקנים. השדות הראשיים הם של המספר של החברה (כמו קודם), ו-numbers הם כל המספרים.
create or replace function wa_status() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('configured', true, 'state', state, 'phone', phone, 'id_instance', id_instance,
                                             'new_chat_as_lead', new_chat_as_lead, 'updated_at', updated_at, 'connection_id', id)
                     from wa_connections where account_id = current_account_id() and user_id is null),
                  jsonb_build_object('configured', false))
      || jsonb_build_object('numbers', coalesce((
           select jsonb_agg(jsonb_build_object('id', w.id, 'user_id', w.user_id, 'label', coalesce(w.label, u.full_name),
                                               'phone', w.phone, 'state', w.state, 'new_chat_as_lead', w.new_chat_as_lead)
                            order by w.user_id nulls first, u.full_name)
             from wa_connections w left join users u on u.id = w.user_id
            where w.account_id = current_account_id()), '[]'::jsonb))
$$;
revoke execute on function wa_status() from public, anon;
grant execute on function wa_status() to authenticated, service_role;

-- רשימת השיחות: גם מאיזה מספר הייתה ההודעה האחרונה
create or replace view wa_chats with (security_invoker = true) as
select distinct on (m.account_id, m.chat_id)
       m.chat_id, m.contact_id, m.phone_e164,
       coalesce(c.full_name, m.sender_name, m.phone_e164) as name, c.owner_id,
       m.body as last_body, m.media_type as last_media, m.direction as last_direction, m.created_at as last_at,
       (select count(*) from messages u where u.account_id = m.account_id and u.chat_id = m.chat_id
           and u.direction = 'in' and u.read_at is null and u.deleted_at is null)::int as unread,
       m.wa_connection_id as last_connection_id
  from messages m left join contacts c on c.id = m.contact_id
 where m.channel = 'whatsapp' and m.chat_id is not null and m.deleted_at is null
 order by m.account_id, m.chat_id, m.created_at desc;
