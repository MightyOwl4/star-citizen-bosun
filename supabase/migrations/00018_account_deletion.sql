-- 006 follow-up: self-service account deletion (Settings → Account).
--
-- A client cannot touch auth.users, so a SECURITY DEFINER function
-- deletes the caller's own account: public.users first (cascades all
-- user data), then the auth identity itself. auth.uid() scoping means
-- it can only ever delete the caller.
--
-- NOTE for the RLS audit test (006 T06): this joins the reviewed
-- security-definer whitelist (log_holding_change, handle_new_auth_user).
create or replace function delete_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  delete from public.users where id = uid;
  -- hosted-only: the local dev stack has no auth.users table
  if to_regclass('auth.users') is not null then
    execute 'delete from auth.users where id = $1' using uid;
  end if;
end;
$$;

revoke execute on function delete_account() from public;
revoke execute on function delete_account() from anon;
grant execute on function delete_account() to authenticated;
