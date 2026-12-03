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
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('unit-plans', 'unit-plans', true, 10485760, array['image/png','image/jpeg','image/webp','application/pdf'])
on conflict (id) do nothing;
create policy unit_plans_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'unit-plans' and (storage.foldername(name))[1] = (select current_account_id())::text and (select is_manager()));
create policy unit_plans_update on storage.objects for update to authenticated
  using (bucket_id = 'unit-plans' and (storage.foldername(name))[1] = (select current_account_id())::text and (select is_manager()));
create policy unit_plans_delete on storage.objects for delete to authenticated
  using (bucket_id = 'unit-plans' and (storage.foldername(name))[1] = (select current_account_id())::text and (select is_manager()));
