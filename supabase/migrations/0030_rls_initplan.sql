-- מהירות: בכללי ההרשאה, הפונקציות שלא תלויות בשורה (החברה של המשתמש, אם הוא מנהל, מי המשתמש)
-- מחושבות פעם אחת לשאילתה במקום פעם לכל שורה. בלי שינוי בהרשאות עצמן.
do $$
declare r record; q text; c text; sql text;
  wrap constant text := '\m(current_account_id|is_manager|is_admin|current_user_role)\(\)';
begin
  for r in select p.polname, c2.relname, pg_get_expr(p.polqual, p.polrelid) qual, pg_get_expr(p.polwithcheck, p.polrelid) chk
             from pg_policy p join pg_class c2 on c2.oid = p.polrelid join pg_namespace n on n.oid = c2.relnamespace
            where n.nspname = 'public'
  loop
    q := r.qual; c := r.chk;
    if coalesce(q, '') ~ 'SELECT (current_account_id|is_manager|is_admin|auth\.uid)' or coalesce(c, '') ~ 'SELECT (current_account_id|is_manager|is_admin|auth\.uid)' then continue; end if;
    if q is not null then q := regexp_replace(regexp_replace(q, 'auth\.uid\(\)', '(select auth.uid())', 'g'), wrap, '(select \1())', 'g'); end if;
    if c is not null then c := regexp_replace(regexp_replace(c, 'auth\.uid\(\)', '(select auth.uid())', 'g'), wrap, '(select \1())', 'g'); end if;
    if q is distinct from r.qual or c is distinct from r.chk then
      sql := format('alter policy %I on public.%I', r.polname, r.relname);
      if q is not null then sql := sql || format(' using (%s)', q); end if;
      if c is not null then sql := sql || format(' with check (%s)', c); end if;
      execute sql;
    end if;
  end loop;
end $$;
