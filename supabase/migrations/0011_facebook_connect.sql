-- חיבור פייסבוק בלחיצה: אדמין מתחבר עם חשבון הפייסבוק שלו, בוחר עמוד, והמערכת נרשמת ללידים של העמוד.
-- הטוקנים נשמרים כאן ונגישים רק לפונקציות הקצה (RLS בלי מדיניות).
create table if not exists fb_pages (
  page_id text primary key,
  account_id uuid not null references accounts(id),
  name text not null,
  access_token text not null,
  subscribed boolean not null default false,
  connected_by uuid references users(id),
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table fb_pages enable row level security;

create table if not exists fb_oauth_states (
  state text primary key,
  account_id uuid not null references accounts(id),
  user_id uuid not null references users(id),
  expires_at timestamptz not null default now() + interval '15 minutes'
);
alter table fb_oauth_states enable row level security;
