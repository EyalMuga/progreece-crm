-- חיפוש מתעניינים: המילים בכל סדר, גם בשם בשפה השנייה, וכשאין התאמה מלאה מוצגים השמות הקרובים ביותר
create or replace function search_contacts(q text, lim int default 10)
returns setof contacts language sql stable set search_path = public as $$
  with p as (
    select btrim(q) as q, ltrim(regexp_replace(q, '[^0-9]', '', 'g'), '0') as digits,
           array(select t from regexp_split_to_table(lower(btrim(regexp_replace(q, '[(),."״׳'']', ' ', 'g'))), '\s+') t where t <> '') as toks
  ), s as (
    select c as rec, c.full_name, c.last_activity_at,
           -- כל המילים שהוקלדו מופיעות, בכל סדר ("יואב אסא" מוצא את "אסא יואב")
           (select bool_and(position(t in lower(concat_ws(' ', c.full_name, c.email, c.company, c.name_he, c.name_en))) > 0) from unnest(p.toks) t) as all_toks,
           (length(p.digits) >= 3 and c.phone_e164 like '%' || p.digits || '%') as by_phone,
           -- דמיון לכל מילה בנפרד, כדי לתפוס שגיאות הקלדה ושמות קרובים
           (select avg(word_similarity(t, lower(concat_ws(' ', c.full_name, c.email, c.company, c.name_he, c.name_en)))) from unnest(p.toks) t) as sim,
           p.q as q
      from contacts c, p
     where c.deleted_at is null and length(p.q) >= 2
  ), r as (
    select s.*, (coalesce(all_toks, false) or by_phone) as hit, bool_or(coalesce(all_toks, false) or by_phone) over () as any_hit from s
  )
  select (r.rec).* from r
   -- התאמה מלאה אם יש; אם אין אף אחת, השמות הקרובים ביותר
   where hit or (not any_hit and sim >= 0.45)
   order by hit desc, (r.full_name ilike r.q || '%') desc, sim desc nulls last, r.last_activity_at desc nulls last
   limit least(lim, 50)
$$;
