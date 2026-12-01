#!/bin/sh
# בדיקות סכמה והרשאות מול Postgres מקומי
cd "$(dirname "$0")/.."
su postgres -c "psql -q -c 'drop database if exists crm_test' -c 'create database crm_test'" 2>/dev/null
su postgres -c "psql -q -v ON_ERROR_STOP=1 -d crm_test -f $PWD/tests/00_supabase_stub.sql -f $PWD/supabase/migrations/0001_schema.sql -f $PWD/supabase/migrations/0002_whatsapp.sql -f $PWD/supabase/migrations/0003_bmby_import.sql -f $PWD/supabase/migrations/0004_not_relevant_reason.sql -f $PWD/supabase/migrations/0005_automations.sql -f $PWD/supabase/migrations/0006_last_lead_at.sql -f $PWD/supabase/migrations/0007_owner_change_tasks.sql -f $PWD/supabase/migrations/0008_contact_segment.sql -f $PWD/supabase/migrations/0009_calendar_feed.sql -f $PWD/supabase/migrations/0010_calendar_feed_kinds.sql -f $PWD/supabase/migrations/0011_facebook_connect.sql -f $PWD/supabase/migrations/0012_multi_company.sql -f $PWD/supabase/migrations/0013_signatures.sql -f $PWD/supabase/migrations/0014_leads_by_day.sql -f $PWD/supabase/migrations/0015_delete_opportunity.sql" || exit 1
su postgres -c "psql -q -d crm_test -f $PWD/tests/01_rls_and_logic.sql" 2>&1 | grep -v '^$' | grep -v '^00000000'
