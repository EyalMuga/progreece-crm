-- שמות מתעניינים בשפת הממשק: לכל מתעניין נשמר השם גם בעברית (name_he) וגם באותיות לטיניות (name_en).
-- התעתיק אוטומטי: קודם לפי מילון שמות (name_dict), ומה שלא במילון לפי כללים. אפשר לתקן ידנית בכרטיס.
create table if not exists name_dict (tok text primary key, he text, en text);
alter table name_dict enable row level security;   -- נקרא רק דרך הפונקציות שלמטה

-- מילה בעברית ← אותיות לטיניות, לפי כללים (כשאין במילון). התוצאה סבירה, לא מושלמת: בעברית אין תנועות
create or replace function name_tok_en(t text) returns text language plpgsql immutable as $$
declare w text := t; o text := ''; i int := 1; n int; c text; nx text; r text; pv boolean := true; first_c boolean := true; suf text := '';
        cons constant text := 'bvgdhzchtyklmnsfptzkrsh';
begin
  -- סיומות נפוצות של שמות משפחה
  foreach r in array array['שטיין:stein','ברג:berg','פלד:feld','בוים:baum','וביץ:ovitz','וביץ׳:ovich','וביץ'':ovich','סקי:ski','מן:man','זון:zon','שטרן:stern','בלום:blum','שוילי:shvili','אשווילי:ashvili','ייב:yev','וב:ov','ין:in'] loop
    if length(w) > length(split_part(r, ':', 1)) + 1 and right(w, length(split_part(r, ':', 1))) = split_part(r, ':', 1) then
      suf := split_part(r, ':', 2); w := left(w, length(w) - length(split_part(r, ':', 1))); exit;
    end if;
  end loop;
  n := length(w);
  while i <= n loop
    c := substr(w, i, 1); nx := substr(w, i + 1, 1); r := null;
    if nx in ('''', '׳') then
      r := case c when 'ג' then 'j' when 'צ' then 'ch' when 'ץ' then 'ch' when 'ז' then 'zh' when 'ת' then 'th' else null end;
      if r is not null then i := i + 1; end if;
    end if;
    if r is null then
      r := case c
        when 'א' then case when nx in ('ו', 'י') then '' when i = n and i > 1 then 'a' else 'a' end
        when 'ע' then case when nx in ('ו', 'י') then '' else 'a' end
        when 'ה' then case when i = n and i > 1 then (case when pv then 'h' else 'a' end) else 'h' end
        when 'ו' then case when nx = 'ו' then 'v' when i = 1 then 'v' else 'o' end
        when 'י' then case when i = 1 then 'y' when nx = 'י' then 'ei' else 'i' end
        when 'ב' then case when i = 1 then 'b' else 'v' end
        when 'ג' then 'g' when 'ד' then 'd' when 'ז' then 'z' when 'ח' then 'ch' when 'ט' then 't'
        when 'כ' then case when i > 1 and substr(w, i - 1, 1) = 'י' then 'ch' else 'k' end
        when 'ך' then 'ch' when 'ל' then 'l' when 'מ' then 'm' when 'ם' then 'm' when 'נ' then 'n' when 'ן' then 'n'
        when 'ס' then 's' when 'פ' then case when i = 1 then 'p' else 'f' end when 'ף' then 'f'
        when 'צ' then 'tz' when 'ץ' then 'tz' when 'ק' then 'k' when 'ר' then 'r' when 'ש' then 'sh' when 'ת' then 't'
        else c end;
      if c in ('ו', 'י') and nx = c then i := i + 1; end if;   -- וו / יי נספרות כאות אחת
    end if;
    -- אחרי העיצור הראשון, אם אין אחריו תנועה ואין צרור עיצורים מקובל (שט, בר, גר...), מוסיפים a
    if r <> '' and position(left(r, 1) in 'aeiou') = 0 then
      if not pv and first_c and o <> '' and not (o in ('sh', 's') and r in ('t', 'p', 'k', 'm', 'n', 'l', 'v'))
         and not (r in ('r', 'l') and o in ('b', 'g', 'd', 'k', 'p', 't', 'f')) then o := o || 'a'; end if;
      if o <> '' then first_c := false; end if;
      pv := false;
    elsif r <> '' then pv := true; first_c := false;
    end if;
    o := o || r; i := i + 1;
  end loop;
  -- שני עיצורים בסוף המילה בלי תנועה לפניהם (רג, רן, לד): מוסיפים e לפניהם
  if suf = '' and o ~ '[^aeiou][^aeiou](r|l|n|m)(g|k|d|t|n|s|z)$' then o := regexp_replace(o, '(r|l|n|m)(g|k|d|t|n|s|z)$', 'e\1\2'); end if;
  return o || suf;
end $$;

-- מילה באותיות לטיניות ← עברית, לפי כללים
create or replace function name_tok_he(t text) returns text language plpgsql immutable as $$
declare w text := lower(t); o text := ''; i int := 1; n int; c text; c2 text; c3 text; r text; step int;
begin
  w := translate(w, 'áàâäãåčćçďđéèêëěíìîïłñńňóòôöõřśšșşťțúùûüůýÿžźż', 'aaaaaaccçddeeeeeiiiilnnnooooorssssttuuuuuyyzzz');
  w := replace(w, 'ç', 's');
  w := regexp_replace(w, '([bcdfghjklmnpqrstvwxz])\1', '\1', 'g');   -- אות כפולה
  n := length(w);
  while i <= n loop
    c := substr(w, i, 1); c2 := substr(w, i, 2); c3 := substr(w, i, 3); r := null; step := 1;
    if c3 in ('sch', 'tch') then r := case c3 when 'sch' then 'ש' else 'צ׳' end; step := 3;
    elsif c2 = 'ij' then r := 'י'; step := 2;
    elsif c2 in ('sh', 'ch', 'tz', 'ts', 'th', 'ph', 'kh', 'ck', 'zh', 'dj', 'ou', 'oo', 'ee', 'ei', 'ey', 'ai', 'ay', 'qu') then
      r := case c2 when 'sh' then 'ש' when 'ch' then 'ח' when 'tz' then 'צ' when 'ts' then 'צ' when 'th' then 'ת' when 'ph' then 'פ' when 'kh' then 'ח' when 'ck' then 'ק'
             when 'zh' then 'ז׳' when 'dj' then 'ג׳' when 'ou' then 'ו' when 'oo' then 'ו' when 'ee' then 'י' when 'qu' then 'קו'
             else case when i = 1 then 'איי' else 'יי' end end;
      step := 2;
    else
      r := case c
        when 'a' then case when i = 1 then 'א' when i = n then 'ה' else '' end
        when 'e' then case when i = 1 then 'א' when i = n then 'ה' else '' end
        when 'i' then case when i = 1 then 'אי' else 'י' end
        when 'o' then case when i = 1 then 'או' else 'ו' end
        when 'u' then case when i = 1 then 'או' else 'ו' end
        when 'y' then 'י' when 'b' then 'ב' when 'v' then 'ב' when 'w' then 'ו'
        when 'c' then case when substr(w, i + 1, 1) in ('e', 'i', 'y') then 'ס' else 'ק' end
        when 'd' then 'ד' when 'f' then 'פ' when 'g' then 'ג' when 'h' then case when i = n then '' else 'ה' end when 'j' then 'ג׳' when 'k' then 'ק' when 'l' then 'ל'
        when 'm' then 'מ' when 'n' then 'נ' when 'p' then 'פ' when 'q' then 'ק' when 'r' then 'ר' when 's' then 'ס' when 't' then 'ט'
        when 'x' then 'קס' when 'z' then 'ז' else c end;
    end if;
    o := o || r; i := i + step;
  end loop;
  -- אותיות סופיות
  if right(o, 1) = 'מ' then o := left(o, length(o) - 1) || 'ם';
  elsif right(o, 1) = 'נ' then o := left(o, length(o) - 1) || 'ן';
  elsif right(o, 1) = 'צ' then o := left(o, length(o) - 1) || 'ץ';
  elsif right(o, 1) = 'פ' and right(w, 1) in ('f') then o := left(o, length(o) - 1) || 'ף';
  end if;
  return o;
end $$;

-- שם מלא בשפה המבוקשת ('he' / 'en'): מילה שכבר כתובה בשפה הזו נשארת כמו שהיא
create or replace function name_translit(p_name text, p_to text) returns text
language plpgsql stable security definer set search_path = public as $$
declare o text := ''; m text[]; w text; v text;
begin
  if p_name is null or btrim(p_name) = '' then return null; end if;
  for m in select regexp_matches(p_name, '([[:alpha:]''׳"״]+)|([^[:alpha:]''׳"״]+)', 'g') loop
    if m[1] is null then o := o || m[2]; continue; end if;
    w := m[1];
    if p_to = 'en' and w ~ '[א-ת]' then
      select d.en into v from name_dict d where d.tok = w;
      o := o || initcap(coalesce(nullif(v, ''), name_tok_en(w)));
    elsif p_to = 'he' and w ~ '^[A-Za-zÀ-ž'']+$' then
      select d.he into v from name_dict d where d.tok = lower(w);
      o := o || coalesce(nullif(v, ''), name_tok_he(w));
    else o := o || w;
    end if;
    v := null;
  end loop;
  return btrim(o);
end $$;
revoke execute on function name_translit(text, text) from public, anon;
grant execute on function name_translit(text, text) to authenticated;

alter table contacts add column if not exists name_he text;
alter table contacts add column if not exists name_en text;

-- השם בשתי השפות מתעדכן עם השם עצמו. תיקון ידני של name_he / name_en נשמר, עד שהשם משתנה שוב
create or replace function tg_contact_names() returns trigger
language plpgsql security definer set search_path = public as $$
declare src text := btrim(coalesce(new.first_name, '') || ' ' || coalesce(new.last_name, ''));
begin
  if tg_op = 'INSERT' or new.first_name is distinct from old.first_name or new.last_name is distinct from old.last_name then
    if tg_op = 'INSERT' or new.name_he is not distinct from old.name_he then new.name_he := case when src ~ '[A-Za-z]' then name_translit(src, 'he') end; end if;
    if tg_op = 'INSERT' or new.name_en is not distinct from old.name_en then new.name_en := case when src ~ '[א-ת]' then name_translit(src, 'en') end; end if;
  elsif tg_op = 'UPDATE' and (to_jsonb(new) - 'name_he' - 'name_en' - 'updated_at') = (to_jsonb(old) - 'name_he' - 'name_en' - 'updated_at') then
    new.updated_at := old.updated_at;   -- שינוי של התעתיק בלבד אינו עדכון של המתעניין
  end if;
  return new;
end $$;
drop trigger if exists contacts_names on contacts;
create trigger contacts_names before insert or update on contacts for each row execute function tg_contact_names();
revoke execute on function tg_contact_names() from public, anon, authenticated;

-- יומן השינויים לא רושם את התעתיק האוטומטי
do $$
declare d text;
begin
  select pg_get_functiondef(oid) into d from pg_proc where proname = 'tg_audit';
  if d not like '%''name_he''%' then
    execute replace(d, '''ai_summary_at'')', '''ai_summary_at'',''name_he'',''name_en'')');
  end if;
end $$;

-- השמות בשתי השפות זמינים גם בתצוגות הלידים וההזדמנויות (עמודות נוספות בסוף)
do $$
declare v text; d text;
begin
  foreach v in array array['leads_view', 'opportunities_view'] loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = v and column_name = 'contact_name_en') then
      d := rtrim(pg_get_viewdef(('public.' || v)::regclass, true), E'; \n');
      d := regexp_replace(d, E'\\n\\s+FROM ', E',\n    c.name_he AS contact_name_he,\n    c.name_en AS contact_name_en\n   FROM ');
      execute format('create or replace view public.%I with (security_invoker = true) as %s', v, d);
    end if;
  end loop;
end $$;
