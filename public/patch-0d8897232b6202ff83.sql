-- כללי חלוקת לידים: לפי פרויקט ו/או מקור הגעה. הכלל הספציפי ביותר קובע.
create table lead_routing_rules (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  name text not null,
  project_id uuid references projects(id),
  media_id uuid references media_sources(id),
  rep_id uuid not null references users(id),
  sort_order int not null default 100,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  deleted_at timestamptz
);
create trigger lead_routing_rules_defaults before insert or update on lead_routing_rules for each row execute function tg_defaults();
alter table lead_routing_rules enable row level security;
create policy lead_routing_rules_select on lead_routing_rules for select to authenticated using (account_id = current_account_id());
create policy lead_routing_rules_write on lead_routing_rules for all to authenticated
  using (account_id = current_account_id() and is_manager()) with check (account_id = current_account_id() and is_manager());

create or replace function route_lead(p_account uuid, p_project uuid, p_media uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select r.rep_id from lead_routing_rules r join users u on u.id = r.rep_id and u.is_active and u.deleted_at is null
   where r.account_id = p_account and r.is_active and r.deleted_at is null
     and (r.project_id is null or r.project_id = p_project) and (r.media_id is null or r.media_id = p_media)
   order by (r.project_id is not null)::int + (r.media_id is not null)::int desc, r.sort_order, r.created_at limit 1
$$;
revoke execute on function route_lead(uuid, uuid, uuid) from public, anon, authenticated;
create or replace function ingest_lead(p_account uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  cc text; v_phone text; v_email text; v_contact contacts; v_lead uuid; v_existing uuid;
  v_media uuid; v_project uuid; v_rep uuid; v_new boolean := false; v_idem text; v_if interfaces; v_auto boolean; v_name text;
begin
  if p_account is null then raise exception 'account required'; end if;
  -- קריאה מתוך האפליקציה: מותר רק לחשבון של המשתמש
  if auth.uid() is not null and p_account is distinct from current_account_id() then
    raise exception 'forbidden';
  end if;
  select default_country_code, auto_assign into cc, v_auto from accounts where id = p_account;
  v_phone := normalize_phone(payload->>'phone', coalesce(cc,'972'));
  v_email := nullif(lower(btrim(payload->>'email')), '');
  if v_phone is null and v_email is null then raise exception 'phone or email required'; end if;

  v_idem := nullif(payload->>'idempotency_key','');
  if v_idem is not null then
    select id into v_existing from leads where account_id = p_account and idempotency_key = v_idem;
    if v_existing is not null then
      return jsonb_build_object('lead_id', v_existing, 'contact_id',
             (select contact_id from leads where id = v_existing), 'duplicate', true);
    end if;
  end if;

  if nullif(payload->>'interface_id','') is not null then
    select * into v_if from interfaces where id = (payload->>'interface_id')::uuid and account_id = p_account and deleted_at is null;
  end if;

  select * into v_contact from contacts
   where account_id = p_account and deleted_at is null
     and ((v_phone is not null and phone_e164 = v_phone) or (v_email is not null and email = v_email))
   order by created_at limit 1;

  -- מספר שנחסם בכרטיס המתעניין לא נפתח כליד חדש
  if v_contact.is_blocked then
    return jsonb_build_object('contact_id', v_contact.id, 'blocked', true);
  end if;

  if nullif(payload->>'media','') is not null then
    select id into v_media from media_sources
     where account_id = p_account and lower(name) = lower(payload->>'media') and deleted_at is null limit 1;
    if v_media is null then
      insert into media_sources(account_id, name) values (p_account, payload->>'media') returning id into v_media;
    end if;
  end if;
  v_media := coalesce(v_media, v_if.default_media_id);
  if nullif(payload->>'project','') is not null then
    select id into v_project from projects
     where account_id = p_account and lower(name) = lower(payload->>'project') and deleted_at is null limit 1;
  end if;
  v_project := coalesce(v_project, v_if.project_id);

  v_rep := coalesce(nullif(payload->>'rep_id','')::uuid, v_if.default_rep_id, v_contact.owner_id, route_lead(p_account, v_project, v_media));
  if v_rep is null and coalesce(v_auto, true) then
    -- סבב: הנציג הפעיל שקיבל ליד לפני הכי הרבה זמן
    select u.id into v_rep from users u
     where u.account_id = p_account and u.is_active and u.deleted_at is null and u.role = 'rep'
     order by (select max(l.created_at) from leads l where l.rep_id = u.id) asc nulls first, u.created_at limit 1;
  end if;

  v_name := btrim(coalesce(payload->>'name', coalesce(payload->>'first_name','') || ' ' || coalesce(payload->>'last_name','')));
  if v_contact.id is null then
    v_new := true;
    insert into contacts(account_id, first_name, last_name, phone, email, city, owner_id, custom)
    values (p_account,
            coalesce(nullif(payload->>'first_name',''), split_part(v_name, ' ', 1)),
            coalesce(nullif(payload->>'last_name',''), nullif(btrim(substr(v_name, length(split_part(v_name, ' ', 1)) + 1)), '')),
            payload->>'phone', v_email, payload->>'city', v_rep, coalesce(payload->'custom','{}'::jsonb))
    returning * into v_contact;
  elsif v_contact.owner_id is null and v_rep is not null then
    update contacts set owner_id = v_rep where id = v_contact.id;
  end if;

  insert into leads(account_id, contact_id, project_id, media_id, interface_id, campaign, ad_group, ad,
                    utm_source, utm_medium, utm_campaign, utm_content, utm_term, gclid, fbclid, fbc,
                    campaign_id, adgroup_id, ad_id, device, city, content, rep_id, is_returning, idempotency_key, custom, direction)
  values (p_account, v_contact.id, v_project, v_media, v_if.id,
          payload->>'campaign', payload->>'ad_group', payload->>'ad',
          payload->>'utm_source', payload->>'utm_medium', payload->>'utm_campaign', payload->>'utm_content', payload->>'utm_term',
          payload->>'gclid', payload->>'fbclid', payload->>'fbc',
          payload->>'campaign_id', payload->>'adgroup_id', payload->>'ad_id',
          payload->>'device', payload->>'city', payload->>'content',
          v_rep, not v_new, v_idem, coalesce(payload->'lead_custom','{}'::jsonb),
          case when payload->>'direction' = 'outbound' then 'outbound' else 'inbound' end)
  returning id into v_lead;

  if v_if.id is not null then update interfaces set last_lead_at = now() where id = v_if.id; end if;

  insert into activities(account_id, contact_id, lead_id, kind, subject, body, status, owner_id)
  values (p_account, v_contact.id, v_lead, 'lead',
          case when v_new then 'ליד חדש' else 'ליד חוזר' end, payload->>'content', 'done', v_rep);

  -- משימת טיפול לאיש המכירות. מסומנת auto כדי שלא תיחשב כטיפול בליד.
  if v_rep is not null then
    insert into activities(account_id, contact_id, lead_id, kind, subject, body, status, owner_id, start_at, end_at, priority, custom)
    values (p_account, v_contact.id, v_lead, 'task', 'ליד חדש: ליצור קשר', payload->>'content', 'open', v_rep,
            now(), now() + interval '30 minutes', 'high', '{"auto": true}');
  end if;

  return jsonb_build_object('lead_id', v_lead, 'contact_id', v_contact.id, 'new_contact', v_new, 'rep_id', v_rep);
end $$;
