-- קליטת ליד: מקור ההגעה נמצא גם לפי השם באנגלית (למשל WhatsApp => "וואטסאפ"), במקום ליצור מקור כפול.
-- מחליפים שורה אחת בהגדרה הקיימת של ingest_lead, כדי לא לדרוס שינויים אחרים בפונקציה.
do $$
declare d text;
begin
  select pg_get_functiondef('public.ingest_lead(uuid, jsonb)'::regprocedure) into d;
  if position('lower(name_en) = lower(payload->>''media'')' in d) = 0 then
    d := replace(d,
      'lower(name) = lower(payload->>''media'') and deleted_at is null limit 1',
      '(lower(name) = lower(payload->>''media'') or lower(name_en) = lower(payload->>''media'')) and deleted_at is null order by (lower(name) = lower(payload->>''media'')) desc limit 1');
    execute d;
  end if;
end $$;
