-- מפתח Anthropic לעוזר ה-AI, לכל חברה. נשמר רק בשרת: אין מדיניות קריאה, כך שאף משתמש לא יכול לקרוא אותו.
-- אדמין שומר או מוחק דרך set_ai_key; כולם רואים רק אם הוא מוגדר וארבעת התווים האחרונים.
create table if not exists account_secrets (
  account_id uuid primary key references accounts(id) on delete cascade,
  anthropic_key text,
  updated_at timestamptz not null default now(),
  updated_by uuid references users(id)
);
alter table account_secrets enable row level security;
revoke all on account_secrets from anon, authenticated;

create or replace function set_ai_key(p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k text := nullif(btrim(coalesce(p_key, '')), '');
begin
  if not is_admin() then raise exception 'רק אדמין יכול לשמור את מפתח ה-AI' using errcode = '42501'; end if;
  if k is not null and k !~ '^sk-ant-[A-Za-z0-9_-]{20,}$' then raise exception 'המפתח לא נראה כמו מפתח של Anthropic (מתחיל ב-sk-ant-)' using errcode = '22023'; end if;
  insert into account_secrets(account_id, anthropic_key, updated_at, updated_by) values (current_account_id(), k, now(), auth.uid())
  on conflict (account_id) do update set anthropic_key = excluded.anthropic_key, updated_at = now(), updated_by = auth.uid();
  return ai_key_status();
end $$;

create or replace function ai_key_status() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('configured', s.anthropic_key is not null, 'last4', right(s.anthropic_key, 4), 'updated_at', s.updated_at)
    from account_secrets s where s.account_id = current_account_id()
  union all select jsonb_build_object('configured', false) where not exists (select 1 from account_secrets where account_id = current_account_id())
  limit 1
$$;
revoke all on function set_ai_key(text) from public, anon;
revoke all on function ai_key_status() from public, anon;
grant execute on function set_ai_key(text), ai_key_status() to authenticated;
