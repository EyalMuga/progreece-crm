-- מחיקת מתעניין (לקוח) ומחיקת ליד. מחיקה רכה: הרשומות מוסתרות מכל המסכים והדוחות ונשארות במסד לשחזור.

-- מתעניין: רק מנהל או אדמין. נמחקים איתו הלידים, הפעולות, ההזדמנויות (היחידות חוזרות למלאי), אנשי הקשר והמסמכים שלו.
create or replace function delete_contact(p_contact uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_acc uuid := current_account_id(); v_now timestamptz := now(); n_leads int; n_acts int; n_opps int;
begin
  if v_acc is null or not is_manager() then raise exception 'רק מנהל יכול למחוק מתעניין' using errcode = '42501'; end if;
  if not exists (select 1 from contacts where id = p_contact and account_id = v_acc and deleted_at is null) then
    raise exception 'המתעניין לא נמצא' using errcode = 'P0002';
  end if;
  update leads set deleted_at = v_now where contact_id = p_contact and account_id = v_acc and deleted_at is null;
  get diagnostics n_leads = row_count;
  update activities set deleted_at = v_now where contact_id = p_contact and account_id = v_acc and deleted_at is null;
  get diagnostics n_acts = row_count;
  update opportunities set deleted_at = v_now, status = 'cancelled' where contact_id = p_contact and account_id = v_acc and deleted_at is null;
  get diagnostics n_opps = row_count;
  update contact_persons set deleted_at = v_now where contact_id = p_contact and account_id = v_acc and deleted_at is null;
  update documents set deleted_at = v_now where contact_id = p_contact and account_id = v_acc and deleted_at is null;
  update contacts set deleted_at = v_now where id = p_contact and account_id = v_acc;
  return jsonb_build_object('leads', n_leads, 'activities', n_acts, 'opportunities', n_opps);
end $$;
revoke execute on function delete_contact(uuid) from public, anon;
grant execute on function delete_contact(uuid) to authenticated;

-- לידים: מנהל מוחק כל ליד; נציג מוחק רק לידים שמשויכים אליו. המתעניין עצמו נשאר.
create or replace function delete_leads(p_ids uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare v_acc uuid := current_account_id(); n int;
begin
  if v_acc is null then raise exception 'not allowed' using errcode = '42501'; end if;
  update leads set deleted_at = now()
   where id = any(p_ids) and account_id = v_acc and deleted_at is null and (is_manager() or rep_id = auth.uid());
  get diagnostics n = row_count;
  if n = 0 then raise exception 'אין הרשאה למחוק את הלידים האלה. נציג מוחק רק לידים שמשויכים אליו.' using errcode = '42501'; end if;
  return n;
end $$;
revoke execute on function delete_leads(uuid[]) from public, anon;
grant execute on function delete_leads(uuid[]) to authenticated;
