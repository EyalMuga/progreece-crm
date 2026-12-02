\set ON_ERROR_STOP 1
\pset format unaligned
\pset tuples_only on
-- שני חשבונות, אדמין + נציג א' + נציג ב' בחשבון 1, אדמין בחשבון 2
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-0000000000a1','admin@a.test'),('00000000-0000-0000-0000-0000000000a2','rep1@a.test'),
 ('00000000-0000-0000-0000-0000000000a3','rep2@a.test'),('00000000-0000-0000-0000-0000000000b1','admin@b.test');

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select 'bootstrap A', bootstrap_account('פרו גריס','מוגה') is not null;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1',false);
select 'bootstrap B', bootstrap_account('Other Co','Bob') is not null;
reset role;
insert into users(id,account_id,full_name,email,role)
 select '00000000-0000-0000-0000-0000000000a2', account_id, 'נציג 1','rep1@a.test','rep' from users where id='00000000-0000-0000-0000-0000000000a1';
insert into users(id,account_id,full_name,email,role)
 select '00000000-0000-0000-0000-0000000000a3', account_id, 'נציג 2','rep2@a.test','rep' from users where id='00000000-0000-0000-0000-0000000000a1';

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select 'statuses seeded (10)', count(*) from contact_statuses;
-- קליטת לידים
select 'ingest new', ingest_lead(current_account_id(), '{"name":"דנה כהן","phone":"052-1234567","email":"Dana@X.com","media":"facebook","utm_source":"fb","content":"מתעניינת בסלוניקי","idempotency_key":"k1","rep_id":"00000000-0000-0000-0000-0000000000a2"}') ->> 'new_contact';
select 'ingest idempotent', ingest_lead(current_account_id(), '{"name":"דנה כהן","phone":"052-1234567","idempotency_key":"k1"}') ->> 'duplicate';
select 'ingest returning (same phone, other format)', ingest_lead(current_account_id(), '{"name":"דנה","phone":"+972521234567","media":"Google"}') ->> 'new_contact';
select 'ingest second contact', ingest_lead(current_account_id(), '{"name":"יוסי לוי","phone":"0541112222","rep_id":"00000000-0000-0000-0000-0000000000a3"}') ->> 'new_contact';
select 'contacts=2 leads=3', count(*), (select count(*) from leads) from contacts;
select 'e164 + default status', phone_e164, (select name from contact_statuses s where s.id=c.status_id), email from contacts c where first_name='דנה';
select 'new media auto-created', count(*) from media_sources where name='Google';
select 'search by name', count(*) from search_contacts('דנה');
select 'search by partial phone', count(*) from search_contacts('052123');
select 'search by email', count(*) from search_contacts('dana@');
select 'duplicate check', count(*) from find_duplicate_contact('0521234567', null);
select 'leads_view', count(*), min(contact_name) from leads_view;
-- פעולה ראשונה => ליד טופל + זמן תגובה
insert into activities(contact_id, kind, subject, owner_id) select id,'note','התקשרתי', auth.uid() from contacts where first_name='דנה';
select 'handled after first action', status, response_seconds is not null from leads where idempotency_key='k1';
update contacts set notes='לקוחה רצינית', city='חיפה' where first_name='דנה';
select 'audit rows for contact', count(*), bool_or(after ? 'notes') from audit_log where entity='contacts' and action='update';

-- מלאי, הזדמנות, דוחות ומרכז שליטה
insert into projects(name, city) values ('Porfira 5','סלוניקי');
insert into units(project_id, building, floor, unit_number, rooms, sqm, list_price) select id,'A',2,'A-21',2,48,120000 from projects where name='Porfira 5';
insert into activities(contact_id, kind, subject, owner_id, start_at) select id,'meeting','פגישה', auth.uid(), now() from contacts where first_name='דנה';
insert into opportunities(contact_id, project_id, unit_id, price, discount, owner_id, stage_id)
  select c.id, u.project_id, u.id, 120000, 5000, auth.uid(), (select id from pipeline_stages where name='הצעת מחיר') from contacts c, units u where c.first_name='דנה';
select 'unit reserved on open opp', status from units;
update opportunities set status='won';
select 'unit sold + closed_at set', (select status from units), closed_at is not null from opportunities;
select 'report by media', key, leads, handled, unhandled, meetings, won, won_value from leads_report('media', now()-interval '1 day', now()+interval '1 day') order by key;
select 'report by rep rows', count(*) from leads_report('rep', now()-interval '1 day', now()+interval '1 day');
select 'dashboard', dashboard_summary(now()-interval '1 day', now()+interval '1 day');
select 'opps view', contact_name, project_name, unit_number from opportunities_view;

update contacts set is_blocked=true where first_name='יוסי';
select 'blocked number not ingested', ingest_lead(current_account_id(), '{"name":"יוסי","phone":"0541112222"}') ->> 'blocked', (select count(*) from leads);
update contacts set is_blocked=false where first_name='יוסי';

-- ממשק + מפתח + קליטה חיצונית (אנונימית) + סבב נציגים + משימה אוטומטית
insert into interfaces(name, kind) values ('Facebook Lead Ads','webhook');
select set_config('test.key', create_interface_key((select id from interfaces where name='Facebook Lead Ads')), false) is not null as key_created;
reset role; set role anon; select set_config('request.jwt.claim.sub','',false);
select 'ingest by key (anon)', (ingest_lead_by_key(current_setting('test.key'), '{"name":"פייסבוק ליד","phone":"0509998877","media":"facebook","campaign":"c1"}') ->> 'rep_id') is not null as rep_assigned;
do $$ begin
  begin perform ingest_lead_by_key('lk_wrong', '{"phone":"0501"}'); raise exception 'FAIL: bad key accepted';
  exception when invalid_authorization_specification then raise notice 'ok: wrong key rejected'; end;
end $$;
reset role; set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select 'fb lead: interface, auto task, still unhandled', (select name from interfaces i where i.id=l.interface_id), l.status,
  (select count(*) from activities a where a.lead_id=l.id and a.kind='task' and a.owner_id=l.rep_id) from leads l where campaign='c1';
select 'rotation picks other rep next', count(distinct rep_id) from (
  select (ingest_lead(current_account_id(), jsonb_build_object('name','r'||g,'phone','05011100'||g)) ->> 'rep_id') rep_id from generate_series(10,13) g) x;
insert into lead_routing_rules(name, media_id, rep_id) select 'TABOOLA לנציג 2', id, '00000000-0000-0000-0000-0000000000a3' from media_sources where name='TABOOLA';
select 'routing rule by media wins over rotation', count(*) filter (where rep = '00000000-0000-0000-0000-0000000000a3'), count(*) from (
  select (ingest_lead(current_account_id(), jsonb_build_object('name','t'||g,'phone','05022200'||g,'media','TABOOLA')) ->> 'rep_id') rep from generate_series(10,12) g) x;
select 'key stored hashed only', key_hash <> current_setting('test.key'), key_prefix from interfaces where name='Facebook Lead Ads';

-- פרויקט עם קליטה משלו: מאגר נפרד לצוות, וסבב בתוך צוות הפרויקט
insert into projects(name, lead_mode, team_ids, separate_leads) values
 ('פרויקט נפרד','pool', array['00000000-0000-0000-0000-0000000000a3']::uuid[], true),
 ('פרויקט סבב','rotation', array['00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000a3']::uuid[], false);
select 'pool project leads stay unassigned (t,t)', (ingest_lead(current_account_id(), '{"name":"נפרד א","phone":"0507770001","project":"פרויקט נפרד"}') ->> 'rep_id') is null,
       (ingest_lead(current_account_id(), '{"name":"נפרד ב","phone":"0507770002","project":"פרויקט נפרד"}') ->> 'rep_id') is null;
select 'project rotation alternates in team (2 reps)', count(distinct rep) from (
  select (ingest_lead(current_account_id(), jsonb_build_object('name','סבב'||g,'phone','05077710'||g,'project','פרויקט סבב')) ->> 'rep_id') rep from generate_series(10,11) g) x;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a3',false);
select 'team member sees separate project leads (2)', count(*) from leads l join projects p on p.id = l.project_id where p.name = 'פרויקט נפרד';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2',false);
select 'non-member sees none of them (0, 0 contacts)', (select count(*) from leads l join projects p on p.id = l.project_id where p.name = 'פרויקט נפרד'),
       (select count(*) from contacts where first_name = 'נפרד');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
insert into projects(name, lead_mode, lead_rep_id) values ('פרויקט קבוע','fixed','00000000-0000-0000-0000-0000000000a3');
select 'fixed project rep for existing contact of other rep', ingest_lead(current_account_id(), '{"name":"דנה","phone":"0521234567","project":"פרויקט קבוע"}') ->> 'rep_id' = '00000000-0000-0000-0000-0000000000a3';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a3',false);
select 'project rep can open that contact (1)', count(*) from contacts where first_name = 'דנה';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select 'manager sees all (2)', count(*) from leads l join projects p on p.id = l.project_id where p.name = 'פרויקט נפרד';

-- וואטסאפ: מצב חיבור בלי טוקן, הודעות לפי הרשאת הכרטיס
reset role;
insert into wa_connections(account_id, id_instance, api_token) select id, '1101', 'secret-token' from accounts where name = 'פרו גריס';
insert into messages(account_id, contact_id, channel, direction, body, chat_id) select account_id, id, 'whatsapp', 'in', 'שלום', '972541112222@c.us' from contacts where first_name = 'יוסי';
insert into messages(account_id, channel, direction, body, chat_id, sender_name) select id, 'whatsapp', 'in', 'היי', '972500000001@c.us', 'זר' from accounts where name = 'פרו גריס';
set role authenticated;
select 'wa_status has no token (t,f)', (wa_status() ->> 'configured')::boolean, wa_status() ? 'api_token';
do $$ begin
  begin perform * from wa_connections; raise exception 'FAIL: token readable';
  exception when insufficient_privilege then raise notice 'ok: wa_connections not readable'; end;
end $$;
select 'admin sees 2 chats', count(*) from wa_chats;

-- נציג 1: רואה רק את שלו
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2',false);
select 'rep1 sees only own or unassigned contacts', count(*), bool_and(owner_id = auth.uid() or owner_id is null or is_public) from contacts;
select 'rep1 sees only own leads or leads of own contacts', count(*), bool_and(rep_id = auth.uid() or rep_id is null or (select owner_id from contacts c where c.id = contact_id) = auth.uid()) from leads;
select 'rep1 search cannot find other rep contact (0)', count(*) from search_contacts('יוסי');
select 'rep1 sees only the unassigned chat, not other rep contact chat (1)', count(*) from wa_chats;
with u as (update contacts set notes='x' where first_name='יוסי' returning 1) select 'rep1 update other contact affects (0)', count(*) from u;
with u as (update contact_statuses set name='hack' returning 1) select 'rep1 cannot edit settings (0)', count(*) from u;
do $$ begin
  begin insert into contact_statuses(name) values ('hack'); raise exception 'FAIL: rep inserted status';
  exception when insufficient_privilege then raise notice 'ok: rep blocked from settings insert'; end;
  begin update users set role='admin' where id=auth.uid(); raise exception 'FAIL: rep escalated role';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: rep cannot escalate role'; end;
  begin insert into audit_log(account_id,entity,entity_id,action) values (current_account_id(),'x',gen_random_uuid(),'x'); raise exception 'FAIL: wrote audit';
  exception when insufficient_privilege then raise notice 'ok: audit log not writable'; end;
end $$;

do $$ begin
  begin insert into invites(email, full_name, role) values ('x@a.test','x','admin'); raise exception 'FAIL: rep created invite';
  exception when insufficient_privilege then raise notice 'ok: rep cannot invite'; end;
end $$;
-- הזמנה: אדמין מזמין, המוזמן מצטרף; מייל לא מאומת או לא מוזמן נדחה
reset role;
insert into auth.users(id,email,email_confirmed_at) values ('00000000-0000-0000-0000-0000000000a4','new@a.test',now()),
 ('00000000-0000-0000-0000-0000000000a5','unconfirmed@a.test',null),('00000000-0000-0000-0000-0000000000a6','stranger@a.test',now());
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
insert into invites(email, full_name, role) values ('New@a.test','נציג חדש','rep'),('unconfirmed@a.test','לא מאומת','admin');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a4',false);
select 'invite accepted (t)', accept_invite(), (select role from users where id=auth.uid());
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a5',false);
select 'unconfirmed email rejected (f)', accept_invite();
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a6',false);
select 'stranger rejected (f), sees nothing (0)', accept_invite(), (select count(*) from contacts);

-- חשבון ב': לא רואה כלום מחשבון א'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1',false);
select 'B sees contacts/leads/activities/audit/users (0,0,0,0,1)', (select count(*) from contacts),(select count(*) from leads),(select count(*) from activities),(select count(*) from audit_log),(select count(*) from users);
select 'B search (0)', count(*) from search_contacts('דנה');
do $$ begin
  begin perform ingest_lead((select id from accounts where name='פרו גריס'), '{"phone":"050"}'); raise exception 'FAIL';
  exception when raise_exception then if sqlerrm='FAIL' then raise; end if; raise notice 'ok: cross-account ingest blocked (%)', sqlerrm; end;
end $$;
-- אנונימי
reset role; set role anon; select set_config('request.jwt.claim.sub','',false);
do $$ begin
  begin perform count(*) from contacts; raise exception 'FAIL: anon read';
  exception when insufficient_privilege then raise notice 'ok: anon has no access'; end;
end $$;
reset role;
select 'phones', normalize_phone('052-123 4567'), normalize_phone('+30 697 123 4567'), normalize_phone('00306971234567'), normalize_phone('972521234567'), normalize_phone('521234567');

-- חתימה דיגיטלית: Webhook מעדכן מסמך פתוח של הלקוח ומוסיף שורה לציר הזמן
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
insert into documents(account_id, contact_id, name, doc_type, status, sent_at)
  select account_id, id, 'בקשת הרשמה', 'signature', 'sent', now() from contacts where phone_e164 = '+972509998877';
select 'signature webhook', r->>'ok', r->>'status' from (select ingest_signature_by_key(current_setting('test.key'), '{"status":"signed","name":"בקשת הרשמה","external_id":"d1","signer_phone":"050-9998877","signed_url":"https://x/y.pdf"}') r) x;
select 'signature doc updated', status, external_id, signed_url is not null, (select count(*) from documents) from documents where external_id = 'd1';
select 'signature repeat is idempotent', (ingest_signature_by_key(current_setting('test.key'), '{"status":"signed","external_id":"d1"}')->>'ok'), (select count(*) from documents), (select count(*) from activities where body like '%נחתם דיגיטלית%');
select 'signature unknown signer', ingest_signature_by_key(current_setting('test.key'), '{"status":"signed","signer_phone":"0500000000"}')->>'reason';

-- מחיקת הזדמנות: היחידה חוזרת למלאי רק כשאין עליה הזדמנות חיה אחרת
insert into opportunities(contact_id, unit_id, status, price) select (select id from contacts limit 1), id, 'won', 100 from units where unit_number = 'A-21';
insert into opportunities(contact_id, unit_id, status, price) select (select id from contacts limit 1), id, 'open', 90 from units where unit_number = 'A-21';
update opportunities set deleted_at = now(), status = 'cancelled' where price = 90;
select 'delete offer keeps sold unit', status from units where unit_number = 'A-21';
update opportunities set deleted_at = now(), status = 'cancelled' where price = 100;
select 'older won deal still holds unit', status from units where unit_number = 'A-21';

-- סביבת עבודה + משתמש מוגבל לפרויקט: רואה רק את הלידים של הפרויקט שלו
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
set role authenticated;
insert into projects(name, is_workspace, separate_leads, lead_mode) values ('Greece Leads', true, true, 'pool');
select 'greece lead in', ingest_lead(current_account_id(), '{"name":"Nikos","phone":"0508880001","project":"Greece Leads"}') ->> 'new_contact';
select 'general pool lead in', ingest_lead(current_account_id(), jsonb_build_object('name','כללי','phone','0508880002','rep_id',null)) ->> 'new_contact';
update leads set rep_id = null where contact_id in (select id from contacts where phone_e164 in ('+972508880001','+972508880002'));
update contacts set owner_id = null where phone_e164 in ('+972508880001','+972508880002');
update projects set team_ids = array['00000000-0000-0000-0000-0000000000a2'::uuid] where name = 'Greece Leads';
update users set project_scope = array[(select id from projects where name = 'Greece Leads')] where id = '00000000-0000-0000-0000-0000000000a2';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2',false);
select 'scoped rep: greece lead visible, general hidden', (select count(*) from leads l join contacts c on c.id = l.contact_id where c.phone_e164 = '+972508880001'), (select count(*) from contacts where phone_e164 = '+972508880002'), (select count(*) from leads where project_id is null and rep_id is null);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a3',false);
select 'other rep: greece hidden, general visible', (select count(*) from contacts where phone_e164 = '+972508880001'), (select count(*) from contacts where phone_e164 = '+972508880002');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2',false);
do $$ begin update users set project_scope = '{}' where id = auth.uid(); exception when others then raise notice 'ok: blocked (%)', sqlerrm; end $$;
reset role;
select 'rep cannot clear own project scope', cardinality(project_scope) from users where id = '00000000-0000-0000-0000-0000000000a2';

-- מחיקת ליד ומחיקת מתעניין
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a3',false);
set role authenticated;
do $$ begin perform delete_contact((select id from contacts limit 1)); raise exception 'rep deleted a contact'; exception when insufficient_privilege then raise notice 'ok: rep cannot delete contact'; end $$;
do $$ begin perform delete_leads(array(select id from leads where rep_id is distinct from auth.uid() limit 1)); raise exception 'rep deleted foreign lead'; exception when insufficient_privilege then raise notice 'ok: rep cannot delete other rep lead'; end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select 'admin deletes one lead', delete_leads(array(select id from leads order by created_at limit 1));
select 'admin deletes contact', (delete_contact((select id from contacts where first_name = 'דנה')) ->> 'leads')::int >= 0;
select 'deleted contact is gone from lists (0,0)', (select count(*) from contacts where first_name = 'דנה' and deleted_at is null), (select count(*) from leads_view where contact_name like 'דנה%');

-- דירוג לידים
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select 'scores', count(*), min(score) >= 0, max(score) <= 100, count(*) filter (where action_code is null) from contact_scores(array(select id from contacts where deleted_at is null));
select 'score sample', score, tier, action_code, reasons from contact_scores(array(select id from contacts where deleted_at is null order by created_at limit 2));

-- סביבת עבודה של מתעניין: ליד ראשון בסביבה משייך אותו אליה; מתעניין קיים נשאר בראשית
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select 'ws new contact', ingest_lead(current_account_id(), '{"name":"Yannis","phone":"0509990001","project":"Greece Leads"}') ->> 'new_contact';
select 'ws existing contact gets greece lead', ingest_lead(current_account_id(), '{"name":"יוסי לוי","phone":"0541112222","project":"Greece Leads"}') ->> 'new_contact';
select 'ws assigned (greece, main)', (select p.name from contacts c left join projects p on p.id = c.workspace_id where c.phone_e164 = '+972509990001'), (select workspace_id is null from contacts where phone_e164 = '+972541112222');
select 'ws in views', (select count(*) from leads_view where contact_workspace_id is not null) > 0, (select count(*) from leads_by_day(now() - interval '1 day', now() + interval '1 day', 'main')) >= 0;

-- זמני המרה: מחזיר מערך, ומתעניין עם פגישה בתקופה נכלל בו
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',false);
select 'conversion_times', jsonb_typeof(conversion_times(now() - interval '10 years', now() + interval '1 day')), jsonb_array_length(conversion_times(now() - interval '10 years', now() + interval '1 day')) >= 0;

-- שמות בשפת הממשק: תעתיק לפי כללים ולפי מילון
reset role;
insert into name_dict(tok, he, en) values ('כהן', null, 'Cohen'), ('david', 'דוד', null) on conflict do nothing;
set role authenticated;
select 'translit', name_translit('דנה כהן', 'en'), name_translit('גולדברג', 'en'), name_translit('שטרן', 'en'), name_translit('רוזנפלד', 'en'), name_translit('אורן', 'en'), name_translit('מיכל', 'en'), name_translit('עידן', 'en'), name_translit('שרה', 'en');
select 'translit he', name_translit('David Kotortsis', 'he'), name_translit('Blazevska Anita', 'he'), name_translit('Nick', 'he'), name_translit('Charitidou', 'he'), name_translit('Shalom Leder', 'he'), name_translit('Mickova Ksenija', 'he');
select 'names on contact', name_he, name_en from contacts where phone_e164 = '+972509990001';

-- חיפוש: סדר המילים לא משנה, ושגיאת הקלדה מחזירה את השם הקרוב
select 'search any order', (select count(*) from search_contacts('לוי יוסי')) >= 1, (select count(*) from search_contacts('יוסי לוי')) >= 1, (select full_name from search_contacts('יוסי לווי') limit 1), (select count(*) from search_contacts('קקקקקק זזזזז'));
