-- שפת הממשק של כל משתמש: נקבעת על ידי האדמין או המשתמש עצמו, והמערכת נפתחת בה בכל מכשיר
alter table users add column if not exists lang text not null default 'he';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'users_lang_check') then
    alter table users add constraint users_lang_check check (lang in ('he', 'en'));
  end if;
end $$;

-- שם באנגלית לרשימות שהחברה מגדירה (סטטוסים, תחנות, מקורות הגעה). משתמש באנגלית רואה אותו; כשהוא ריק מוצג השם הרגיל
alter table contact_statuses add column if not exists name_en text;
alter table pipeline_stages add column if not exists name_en text;
alter table media_sources add column if not exists name_en text;
