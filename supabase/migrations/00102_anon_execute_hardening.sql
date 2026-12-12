-- 00102: anon may execute exactly three functions.
--
-- Hosted Supabase carries default privileges that grant EXECUTE on
-- every new function in `public` to anon, authenticated and
-- service_role. Our migrations revoked `from public`, which does not
-- touch those explicit grants — so on the hosted databases ~45
-- functions were executable by anon (create_org, join_org,
-- invite_preview, the org probes, set_holding, craft_set, …), while
-- the RLS audit, which runs on a plain Postgres without that default,
-- passed. Most raise or do nothing without auth.uid(), but
-- invite_preview and the membership probes were designed signed-in
-- only. Found 2026-12-12 applying 00101.
--
-- 1. anon loses EXECUTE on everything in public except the three
--    intended public doors (the audit's ANON_EXEC list).
-- 2. trigger functions are executable by no API role.
-- 3. new functions stop inheriting the anon grant. (authenticated's
--    default stays: the app's own RPCs rely on it; SECURITY DEFINER
--    ones are revoked by name in their migrations and audited.)
--
-- On a plain Postgres (tests, local) every statement is a no-op.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname,
           p.prorettype = 'trigger'::regtype as is_trigger
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  loop
    if f.proname not in ('shared_ship', 'shared_lens', 'mcp_read') then
      execute format('revoke execute on function %s from anon', f.sig);
    end if;
    if f.is_trigger then
      execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    end if;
  end loop;
end;
$$;

alter default privileges in schema public revoke execute on functions from anon;
