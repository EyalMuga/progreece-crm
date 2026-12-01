-- סנכרון יומן: לכל משתמש קישור מנוי אישי (ICS) ליומן גוגל / Outlook / אייפון.
-- הטבלה סגורה ב-RLS בלי מדיניות; הגישה רק דרך calendar_feed() ודרך פונקציית הקצה calendar.
create table if not exists calendar_feeds (
  user_id uuid primary key references users(id) on delete cascade,
  account_id uuid not null references accounts(id),
  token text not null unique,
  created_at timestamptz not null default now()
);
alter table calendar_feeds enable row level security;

create or replace function calendar_feed(p_rotate boolean default false) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_acc uuid := current_account_id(); v_tok text;
begin
  if v_acc is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_rotate then delete from calendar_feeds where user_id = auth.uid(); end if;
  select token into v_tok from calendar_feeds where user_id = auth.uid();
  if v_tok is null then
    v_tok := 'cal_' || encode(gen_random_bytes(24), 'hex');
    insert into calendar_feeds(user_id, account_id, token) values (auth.uid(), v_acc, v_tok);
  end if;
  return v_tok;
end $$;
revoke all on function calendar_feed(boolean) from public, anon;
grant execute on function calendar_feed(boolean) to authenticated;
