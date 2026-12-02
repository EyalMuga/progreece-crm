-- שלבי הזדמנות המכירה מתחילים מהפגישה: "ליד חדש" ו"שיחת היכרות" שייכים למתעניין, לא להזדמנות
update pipeline_stages ps set deleted_at = now()
 where ps.deleted_at is null and ps.name in ('ליד חדש', 'שיחת היכרות')
   and not exists (select 1 from opportunities o where o.stage_id = ps.id and o.deleted_at is null);

do $$
declare d text := pg_get_functiondef('seed_account_defaults(uuid)'::regprocedure);
begin
  d := replace(d, E'(p_account,''ליד חדש'',''#2563eb'',10,''open''),\n', '');
  d := replace(d, E'(p_account,''שיחת היכרות'',''#0ea5e9'',20,''open''),\n', '');
  d := regexp_replace(d, E'\\s*\\(p_account,''ליד חדש'',''#2563eb'',10,''open''\\),', '', 'g');
  d := regexp_replace(d, E'\\s*\\(p_account,''שיחת היכרות'',''#0ea5e9'',20,''open''\\),', '', 'g');
  execute d;
end $$;
