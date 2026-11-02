-- 00077: share links unlock 48 hours after registration (moderation
-- pack item 5, 2026-10-24 runbook). A throwaway account registered to
-- spray share URLs has to sit out two days first; established accounts
-- never notice. Enforced in the DB — a BEFORE INSERT trigger on both
-- share tables (fleet_share covers /s/*, lens_shares covers /l/* and
-- the org lens links riding the same table) — because a UI check alone
-- is a suggestion. The raised message is user-facing: the web app
-- surfaces mutation errors verbatim.

create or replace function public.assert_share_cooldown()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_created timestamptz;
begin
  select u.created_at into v_created from auth.users u where u.id = auth.uid();
  -- no auth context (owner/service maintenance paths) is not gated
  if v_created is null then
    return new;
  end if;
  if v_created > now() - interval '48 hours' then
    raise exception 'Share links unlock 48 hours after registration — your account is still in the cooldown window.';
  end if;
  return new;
end;
$$;

-- trigger-only: nobody calls this directly
revoke execute on function public.assert_share_cooldown() from public, anon, authenticated;

create trigger fleet_share_cooldown
  before insert on public.fleet_share
  for each row execute function public.assert_share_cooldown();

create trigger lens_shares_cooldown
  before insert on public.lens_shares
  for each row execute function public.assert_share_cooldown();
