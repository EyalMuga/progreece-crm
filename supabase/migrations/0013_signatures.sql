-- מסמכים לחתימה דיגיטלית (Sign-IL): מעקב אחרי מסמך שנשלח ללקוח, ועדכון אוטומטי כשהוא נחתם.
alter table documents alter column file_path drop not null;
alter table documents
  add column if not exists status text not null default 'file' check (status in ('file','sent','viewed','signed','declined','expired')),
  add column if not exists provider text,
  add column if not exists external_id text,
  add column if not exists sign_url text,
  add column if not exists signed_url text,
  add column if not exists sent_at timestamptz,
  add column if not exists signed_at timestamptz,
  add column if not exists custom jsonb not null default '{}';
create unique index if not exists documents_external on documents(account_id, provider, external_id) where external_id is not null;

-- אירוע חתימה מ-Sign-IL (Webhook). המפתח הוא מפתח של ממשק במרכז הממשקים, כמו בקליטת לידים.
-- payload: status, name, external_id, sign_url, signed_url, contact_id | signer_phone | signer_email, raw
create or replace function ingest_signature_by_key(p_key text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_if interfaces; v_acc uuid; cc text; v_contact uuid; v_doc uuid; v_prev text;
  v_status text := coalesce(nullif(payload->>'status', ''), 'signed');
  v_name text := coalesce(nullif(btrim(payload->>'name'), ''), 'מסמך לחתימה');
  v_ext text := nullif(payload->>'external_id', '');
  v_phone text := nullif(btrim(payload->>'signer_phone'), '');
  v_email text := nullif(lower(btrim(payload->>'signer_email')), '');
begin
  select * into v_if from interfaces where key_hash = encode(sha256(p_key::bytea), 'hex') and is_active and deleted_at is null;
  if v_if.id is null then raise exception 'invalid key' using errcode = '28000'; end if;
  v_acc := v_if.account_id;
  if v_status not in ('sent','viewed','signed','declined','expired') then v_status := 'signed'; end if;
  select default_country_code into cc from accounts where id = v_acc;

  -- מסמך שכבר מוכר לפי המזהה של Sign-IL
  if v_ext is not null then
    select id, contact_id, status into v_doc, v_contact, v_prev from documents
     where account_id = v_acc and provider = 'sign-il' and external_id = v_ext and deleted_at is null;
  end if;
  if v_contact is null and nullif(payload->>'contact_id', '') is not null then
    begin
      select id into v_contact from contacts where account_id = v_acc and id = (payload->>'contact_id')::uuid and deleted_at is null;
    exception when others then v_contact := null; end;
  end if;
  if v_contact is null then
    select id into v_contact from contacts c
     where c.account_id = v_acc and c.deleted_at is null
       and ((normalize_phone(v_phone, cc) is not null and c.phone_e164 = normalize_phone(v_phone, cc)) or (v_email is not null and c.email = v_email))
     order by c.created_at limit 1;
  end if;
  if v_contact is null then return jsonb_build_object('ok', false, 'reason', 'contact not found'); end if;

  -- מסמך שנפתח מה-CRM וממתין לחתימה אצל אותו לקוח: קודם לפי שם, אחרת האחרון
  if v_doc is null then
    select id, status into v_doc, v_prev from documents
     where account_id = v_acc and contact_id = v_contact and deleted_at is null and status in ('sent','viewed') and external_id is null
     order by (lower(name) = lower(v_name)) desc, created_at desc limit 1;
  end if;

  if v_doc is null then
    insert into documents(account_id, contact_id, name, doc_type, status, provider, external_id, sign_url, signed_url, sent_at, signed_at, custom)
    values (v_acc, v_contact, v_name, 'signature', v_status, 'sign-il', v_ext, nullif(payload->>'sign_url', ''), nullif(payload->>'signed_url', ''),
            now(), case when v_status = 'signed' then now() end, coalesce(payload->'raw', '{}'::jsonb))
    returning id into v_doc;
  else
    update documents set status = v_status, provider = 'sign-il', external_id = coalesce(external_id, v_ext),
           sign_url = coalesce(nullif(payload->>'sign_url', ''), sign_url), signed_url = coalesce(nullif(payload->>'signed_url', ''), signed_url),
           signed_at = case when v_status = 'signed' then coalesce(signed_at, now()) else signed_at end,
           custom = coalesce(payload->'raw', custom), updated_at = now()
     where id = v_doc;
  end if;

  -- שורה בציר הזמן של הלקוח, פעם אחת לכל שינוי סטטוס
  if v_prev is distinct from v_status and v_status in ('signed','declined') then
    insert into activities(account_id, contact_id, kind, body, status, completed_at, owner_id)
    select v_acc, v_contact, 'note',
           case v_status when 'signed' then 'המסמך "' || v_name || '" נחתם דיגיטלית (Sign-IL)' else 'הלקוח סירב לחתום על "' || v_name || '" (Sign-IL)' end,
           'done', now(), c.owner_id from contacts c where c.id = v_contact;
  end if;
  return jsonb_build_object('ok', true, 'document_id', v_doc, 'contact_id', v_contact, 'status', v_status);
end $$;
revoke execute on function ingest_signature_by_key(text, jsonb) from public, anon, authenticated;
grant execute on function ingest_signature_by_key(text, jsonb) to service_role;
