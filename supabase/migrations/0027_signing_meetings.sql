-- ───────────────────────── מפגש חתימה ─────────────────────────
-- פגישה מסוג "מפגש חתימה" (במשרד): סיום המכירה, לא פגישת מכירה. כברירת מחדל היא לא נספרת בסטטיסטיקות הפגישות
-- (לידים שהגיעו לפגישה, סיכום לוח הבקרה, זמני המרה), ואחריה לא נפתחת משימת "פולואפ אחרי פגישה".
-- הגדרה בחברה (settings.signing_in_stats.on) מחזירה אותה לספירה.

alter table activities add column if not exists meeting_type text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'activities_meeting_type_check') then
    alter table activities add constraint activities_meeting_type_check check (meeting_type is null or meeting_type in ('sale', 'signing'));
  end if;
end $$;

create or replace function stats_include_signing() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (settings->'signing_in_stats'->>'on')::boolean from accounts where id = current_account_id()), false)
$$;
grant execute on function stats_include_signing() to authenticated, service_role;

-- בפונקציות הסטטיסטיקה: פגישה = פגישה שאינה מפגש חתימה (אלא אם החברה ביקשה לספור גם אותן)
do $$
declare f text; d text;
begin
  foreach f in array array['leads_report(text,timestamp with time zone,timestamp with time zone,uuid[])',
                           'dashboard_summary(timestamp with time zone,timestamp with time zone,uuid[])',
                           'conversion_times(timestamp with time zone,timestamp with time zone,text,uuid[])'] loop
    if to_regprocedure(f) is null then continue; end if;
    d := pg_get_functiondef(f::regprocedure);
    if position('stats_include_signing()' in d) > 0 then continue; end if;
    execute replace(d, 'kind = ''meeting''', 'kind = ''meeting'' and (meeting_type is distinct from ''signing'' or stats_include_signing())');
  end loop;
  -- אחרי מפגש חתימה לא נפתח "פולואפ אחרי פגישה"
  d := pg_get_functiondef('tg_activity_followup()'::regprocedure);
  if position('meeting_type' in d) = 0 then
    execute replace(d, 'elsif new.kind = ''meeting''', 'elsif new.kind = ''meeting'' and new.meeting_type is distinct from ''signing''');
  end if;
end $$;
