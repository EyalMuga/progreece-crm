-- סימון ליד כלא רלוונטי עם סיבה. הסיבה נשמרת בליד (custom.not_relevant_reason) ומתווספת להתנגדויות של המתעניין.
create or replace function set_lead_not_relevant(p_lead uuid, p_reason text) returns void
language plpgsql security invoker set search_path = public as $$
declare v_contact uuid; r text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  update leads set status = 'not_relevant', handled_at = coalesce(handled_at, now()),
         custom = case when r is null then custom - 'not_relevant_reason' else custom || jsonb_build_object('not_relevant_reason', r) end
   where id = p_lead returning contact_id into v_contact;
  if v_contact is null then raise exception 'lead not found' using errcode = 'P0002'; end if;
  if r is not null then
    update contacts set objections = case when coalesce(objections, '') = '' then r
                                          when position(r in objections) > 0 then objections else objections || ' · ' || r end
     where id = v_contact;
  end if;
end $$;
grant execute on function set_lead_not_relevant(uuid, text) to authenticated;

-- רשימת סיבות קבועה לכל חשבון (ניתנת לעריכה בהגדרות ← שדות מותאמים)
insert into custom_field_defs(account_id, entity, key, label, field_type, options, sort_order)
select a.id, 'lead', 'not_relevant_reason', 'סיבת לא רלוונטי', 'select',
       '["המחיר יקר לו","לא מעוניין","חשב שזה מיקום אחר","מחפש למגורים ולא להשקעה","אין תקציב / מימון","כבר קנה במקום אחר","לא ענה אחרי כמה ניסיונות","פרטים שגויים","ליד כפול"]'::jsonb, 900
  from accounts a
 where not exists (select 1 from custom_field_defs d where d.account_id = a.id and d.key = 'not_relevant_reason' and d.deleted_at is null);
