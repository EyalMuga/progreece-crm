-- ───────────────────────── וואטסאפ בתוך המערכת ─────────────────────────
-- חיבור המספר בסריקת QR (מכשיר מקושר) דרך GREEN-API. הודעות נכנסות ויוצאות נשמרות בטבלת messages,
-- וכל המשתמשים רואים אותן בזמן אמת בכרטיס המתעניין ובתיבת הוואטסאפ.

-- הודעה יכולה להגיע ממספר שעוד אין לו כרטיס
alter table messages alter column contact_id drop not null;
alter table messages
  add column if not exists chat_id text,          -- מזהה השיחה בוואטסאפ, למשל 972521234567@c.us
  add column if not exists phone_e164 text,
  add column if not exists sender_name text,
  add column if not exists media_type text,       -- image / video / document / audio / location
  add column if not exists file_name text,
  add column if not exists read_at timestamptz;   -- הודעה נכנסת שנקראה במערכת
-- מזהה ההודעה בוואטסאפ: אותה הודעה לא נשמרת פעמיים (שליחה מהמערכת + ה-webhook שחוזר עליה)
create unique index if not exists messages_external on messages(account_id, external_id);
create index if not exists messages_chat on messages(account_id, chat_id, created_at desc);

-- הרשאות: שיחה של מתעניין לפי ההרשאה לכרטיס; שיחה בלי כרטיס גלויה לכל החשבון
drop policy if exists messages_select on messages;
drop policy if exists messages_insert on messages;
drop policy if exists messages_update on messages;
create policy messages_select on messages for select to authenticated
  using (account_id = current_account_id() and (contact_id is null or can_access_contact(contact_id)));
create policy messages_insert on messages for insert to authenticated
  with check (account_id = current_account_id() and (contact_id is null or can_access_contact(contact_id)));
create policy messages_update on messages for update to authenticated
  using (account_id = current_account_id() and (contact_id is null or can_access_contact(contact_id)))
  with check (account_id = current_account_id());

-- פרטי החיבור (כולל הטוקן). אין policy בכלל: רק פונקציית השרת קוראת וכותבת.
create table if not exists wa_connections (
  account_id uuid primary key references accounts(id),
  provider text not null default 'greenapi',
  api_url text not null default 'https://api.green-api.com',
  id_instance text not null,
  api_token text not null,
  hook_token text not null default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  phone text,
  state text,
  new_chat_as_lead boolean not null default true,  -- מספר חדש שכותב נפתח כליד (מקור: WhatsApp)
  connected_by uuid references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table wa_connections enable row level security;
revoke all on wa_connections from anon, authenticated;

-- מצב החיבור לאפליקציה, בלי הטוקן
create or replace function wa_status() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('configured', true, 'state', state, 'phone', phone, 'id_instance', id_instance,
                                             'new_chat_as_lead', new_chat_as_lead, 'updated_at', updated_at)
                     from wa_connections where account_id = current_account_id()),
                  jsonb_build_object('configured', false))
$$;
revoke execute on function wa_status() from public, anon;
grant execute on function wa_status() to authenticated, service_role;

-- רשימת השיחות: ההודעה האחרונה בכל שיחה, עם מספר ההודעות שלא נקראו
create or replace view wa_chats with (security_invoker = true) as
select distinct on (m.account_id, m.chat_id)
       m.chat_id, m.contact_id, m.phone_e164,
       coalesce(c.full_name, m.sender_name, m.phone_e164) as name, c.owner_id,
       m.body as last_body, m.media_type as last_media, m.direction as last_direction, m.created_at as last_at,
       (select count(*) from messages u where u.account_id = m.account_id and u.chat_id = m.chat_id
           and u.direction = 'in' and u.read_at is null and u.deleted_at is null)::int as unread
  from messages m left join contacts c on c.id = m.contact_id
 where m.channel = 'whatsapp' and m.chat_id is not null and m.deleted_at is null
 order by m.account_id, m.chat_id, m.created_at desc;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'messages') then
    alter publication supabase_realtime add table messages;
  end if;
end $$;
