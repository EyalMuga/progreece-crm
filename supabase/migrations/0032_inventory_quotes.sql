-- טיוטה (ענף inventory-draft): מלאי לפני מכירה והצעות מחיר למשקיעים. לא מוחל על השרת עד שהטיוטה מאושרת.
-- דירה: שטח ברוטו (sqm, קיים), נטו, וצפי שכירות. פרויקט: מודל עלויות הרכישה וההשכרה לחישוב.
alter table units add column if not exists net_sqm numeric;
-- צפי שכירות לדירה: {"mode":"short"|"long", "short": {"low":{"night":55,"occ":75},"mid":{...},"high":{...}}, "long": {"monthly": 650}}
alter table units add column if not exists rent jsonb not null default '{}'::jsonb;
-- נתוני החישוב של הפרויקט (אחוזים כמספרים: 3.09 = 3.09%):
-- {"tax_pct":3.09,"lawyer_pct":1,"notary_pct":2,"broker_pct":2,"vat_pct":24,"furnish_per_sqm":100,"mgmt_pct":25,"extra_pct":10,"days":365,"price_includes_costs":true}
alter table projects add column if not exists calc jsonb not null default '{}'::jsonb;
alter table projects add column if not exists description text;

-- תוכניות הדירות: תיקייה ציבורית לקריאה (הקישור נשלח למשקיעים), העלאה רק למשתמשי החברה, לתיקייה של החברה
do $$ begin
  if to_regclass('storage.buckets') is null then return; end if;   -- סביבת בדיקות בלי storage
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('unit-plans', 'unit-plans', true, 10485760, array['image/png','image/jpeg','image/webp','application/pdf'])
  on conflict (id) do nothing;
  execute $p$create policy unit_plans_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'unit-plans' and (storage.foldername(name))[1] = (select current_account_id())::text and (select is_manager()))$p$;
  execute $p$create policy unit_plans_update on storage.objects for update to authenticated
    using (bucket_id = 'unit-plans' and (storage.foldername(name))[1] = (select current_account_id())::text and (select is_manager()))$p$;
  execute $p$create policy unit_plans_delete on storage.objects for delete to authenticated
    using (bucket_id = 'unit-plans' and (storage.foldername(name))[1] = (select current_account_id())::text and (select is_manager()))$p$;
end $$;

-- תוכניות קומה לבחירת דירה מתוך שרטוט. areas: [{ "id": "...", "points": [[x,y],...] (0..1 מהתמונה), "units": { "<קומה>": "<unit_id>" } }]
-- floors: הקומות שבנויות לפי התוכנית הזו (קומה טיפוסית אחת יכולה לשמש כמה קומות)
create table if not exists floor_plans (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id),
  project_id uuid not null references projects(id),
  building text,
  name text not null,
  image_url text not null,
  floors int[] not null default '{}',
  areas jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references users(id),
  deleted_at timestamptz
);
create index if not exists floor_plans_project on floor_plans(project_id);
create trigger floor_plans_defaults before insert or update on floor_plans for each row execute function tg_defaults();
alter table floor_plans enable row level security;
create policy floor_plans_select on floor_plans for select to authenticated using (account_id = (select current_account_id()));
create policy floor_plans_insert on floor_plans for insert to authenticated with check (account_id = (select current_account_id()) and (select is_manager()));
create policy floor_plans_update on floor_plans for update to authenticated using (account_id = (select current_account_id()) and (select is_manager())) with check (account_id = (select current_account_id()));
create policy floor_plans_delete on floor_plans for delete to authenticated using (account_id = (select current_account_id()) and (select is_admin()));
