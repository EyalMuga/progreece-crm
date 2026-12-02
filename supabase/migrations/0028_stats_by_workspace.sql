-- ───────────────── סטטיסטיקות לפי סביבת עבודה (פרויקט כמו Greece Leads) ─────────────────
-- כשבוחרים סביבה בסרגל העליון, גם הסיכומים והדוחות מחושבים רק על המתעניינים שלה.
-- p_workspace: ריק = הכול, 'main' = הראשית (בלי סביבה), אחרת מזהה הסביבה.

create or replace function ws_match(w uuid, p text) returns boolean
language sql immutable as $$ select coalesce(p, '') = '' or (p = 'main' and w is null) or w::text = p $$;

create or replace function contact_in_ws(cid uuid, p text) returns boolean
language sql stable set search_path = public as $$
  select coalesce(p, '') = '' or ws_match((select c.workspace_id from contacts c where c.id = cid), p)
$$;
grant execute on function ws_match(uuid, text) to authenticated, service_role;
grant execute on function contact_in_ws(uuid, text) to authenticated, service_role;

-- גרסה עם p_workspace לסיכום ולדוח הלידים, שנבנית מההגדרה הקיימת (כולל השינויים שכבר נעשו בה).
-- הפרמטרים בלי ברירת מחדל, כדי שלא תהיה התנגשות עם הגרסה הישנה (שנשארת לתאימות).
do $$
declare d text;
begin
  d := pg_get_functiondef('dashboard_summary(timestamp with time zone,timestamp with time zone,uuid[])'::regprocedure);
  d := replace(d, 'p_reps uuid[] DEFAULT NULL::uuid[])', 'p_reps uuid[], p_workspace text)');
  d := replace(d, '(p_reps is null or l.rep_id = any(p_reps))', '(p_reps is null or l.rep_id = any(p_reps)) and contact_in_ws(l.contact_id, p_workspace)');
  d := replace(d, '(p_reps is null or c.owner_id = any(p_reps))', '(p_reps is null or c.owner_id = any(p_reps)) and ws_match(c.workspace_id, p_workspace)');
  d := replace(d, '(p_reps is null or a.owner_id = any(p_reps))', '(p_reps is null or a.owner_id = any(p_reps)) and contact_in_ws(a.contact_id, p_workspace)');
  d := replace(d, '(p_reps is null or o.owner_id = any(p_reps))', '(p_reps is null or o.owner_id = any(p_reps)) and contact_in_ws(o.contact_id, p_workspace)');
  execute d;

  d := pg_get_functiondef('leads_report(text,timestamp with time zone,timestamp with time zone,uuid[])'::regprocedure);
  d := replace(d, 'p_reps uuid[] DEFAULT NULL::uuid[])', 'p_reps uuid[], p_workspace text)');
  d := replace(d, 'and (p_reps is null or l.rep_id = any(p_reps))', 'and (p_reps is null or l.rep_id = any(p_reps)) and ws_match(c.workspace_id, p_workspace)');
  execute d;

  -- ייצוא סגמנט: p->>'workspace'
  d := pg_get_functiondef('contact_segment(jsonb)'::regprocedure);
  if position('ws_match(' in d) = 0 then
    d := replace(d, E'where c.deleted_at is null\n', E'where c.deleted_at is null and ws_match(c.workspace_id, p->>''workspace'')\n');
    execute d;
  end if;
end $$;
grant execute on function dashboard_summary(timestamptz, timestamptz, uuid[], text) to authenticated;
grant execute on function leads_report(text, timestamptz, timestamptz, uuid[], text) to authenticated;
