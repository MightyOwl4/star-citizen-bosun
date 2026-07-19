-- 006 — accounts & auth lockdown (the public-rollout gate).
--
-- !! APPLY ONLY AFTER the first real OAuth sign-in works in the web
-- !! app (006 T04): this migration removes every dev-mode policy and
-- !! anon write grant, so unauthenticated flows stop working here.
--
-- Sandbox model: the publishable key is public by design; row access
-- is decided per-query by RLS keyed on auth.uid(). Clarified
-- 2026-07-18: dev-user data is DROPPED, not migrated.

-- ============================================ local-stack shims =======
-- The local dev stack (001 T12) is plain Postgres: no auth schema, no
-- auth.uid(). Policies below reference auth.uid(), so provide the
-- PostgREST-convention stub where Supabase isn't present.
do $$
begin
  if not exists (select 1 from pg_namespace where nspname = 'auth') then
    create schema auth;
    create function auth.uid() returns uuid
      language sql stable
      as $f$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $f$;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end;
$$;

-- ================================================= profile on signup ===
-- public.users becomes a profile table keyed to auth.users. Handle is
-- best-effort from provider metadata (Discord global_name, Google
-- name), falling back to the id tail; users can rename later
-- (public-profiles feature).
create or replace function handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.users (id, handle)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data -> 'custom_claims' ->> 'global_name',
      new.raw_user_meta_data ->> 'global_name',
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      new.raw_user_meta_data ->> 'preferred_username',
      split_part(coalesce(new.email, ''), '@', 1),
      left(new.id::text, 8)
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- hosted-only (auth.users is a real table only on Supabase; the local
-- stack has just the schema stub — there, profile rows seed manually).
-- Backfill covers accounts that signed up BEFORE this trigger existed.
do $$
begin
  if to_regclass('auth.users') is not null then
    execute 'create trigger on_auth_user_created
      after insert on auth.users
      for each row execute function handle_new_auth_user()';
    insert into public.users (id, handle)
    select
      u.id,
      coalesce(
        u.raw_user_meta_data -> 'custom_claims' ->> 'global_name',
        u.raw_user_meta_data ->> 'global_name',
        u.raw_user_meta_data ->> 'full_name',
        u.raw_user_meta_data ->> 'name',
        u.raw_user_meta_data ->> 'preferred_username',
        split_part(coalesce(u.email, ''), '@', 1),
        left(u.id::text, 8)
      )
    from auth.users u
    on conflict (id) do nothing;
  end if;
end;
$$;

-- ============================================== drop dev user + data ===
-- Cascades take holdings (-> compositions), presets, refinery orders;
-- holding_changes rows for the dev user are removed explicitly (the
-- audit log has no FK cascade by design).
delete from holding_changes
  where user_id = '00000000-0000-4000-8000-000000000001';
delete from users
  where id = '00000000-0000-4000-8000-000000000001';

-- ======================================================= holdings ===
drop policy "dev select" on holdings;
drop policy "dev insert" on holdings;
drop policy "dev update" on holdings;
drop policy "dev delete" on holdings;
create policy "own rows" on holdings
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke insert, update, delete on holdings from anon;
grant select, insert, update, delete on holdings to authenticated;

-- ================================================ holding_changes ===
-- Owner-readable; writes stay exclusively via the SECURITY DEFINER
-- audit trigger (log_holding_change) — no direct write grants.
drop policy "dev select" on holding_changes;
create policy "own rows read" on holding_changes
  for select to authenticated
  using (user_id = (select auth.uid()));

-- =========================================== holding_compositions ===
drop policy "dev select" on holding_compositions;
drop policy "dev insert" on holding_compositions;
drop policy "dev update" on holding_compositions;
drop policy "dev delete" on holding_compositions;
create policy "own rows" on holding_compositions
  for all to authenticated
  using (exists (
    select 1 from holdings h
    where h.id = holding_id and h.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from holdings h
    where h.id = holding_id and h.user_id = (select auth.uid())
  ));
revoke insert, update, delete on holding_compositions from anon;
grant select, insert, update, delete on holding_compositions to authenticated;

-- ================================================== craft_presets ===
drop policy "dev all" on craft_presets;
create policy "own rows" on craft_presets
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke insert, update, delete on craft_presets from anon;
grant select, insert, update, delete on craft_presets to authenticated;

drop policy "dev all" on craft_preset_values;
create policy "own rows" on craft_preset_values
  for all to authenticated
  using (exists (
    select 1 from craft_presets p
    where p.id = preset_id and p.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from craft_presets p
    where p.id = preset_id and p.user_id = (select auth.uid())
  ));
revoke insert, update, delete on craft_preset_values from anon;
grant select, insert, update, delete on craft_preset_values to authenticated;

-- ================================================ refinery_orders ===
drop policy "dev all" on refinery_orders;
create policy "own rows" on refinery_orders
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke insert, update, delete on refinery_orders from anon;
grant select, insert, update, delete on refinery_orders to authenticated;

drop policy "dev all" on refinery_order_yields;
create policy "own rows" on refinery_order_yields
  for all to authenticated
  using (exists (
    select 1 from refinery_orders o
    where o.id = order_id and o.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from refinery_orders o
    where o.id = order_id and o.user_id = (select auth.uid())
  ));
revoke insert, update, delete on refinery_order_yields from anon;
grant select, insert, update, delete on refinery_order_yields to authenticated;

-- ================================================== role plumbing ===
-- 00002 only provisioned anon; authenticated needs schema/read access
-- and sequence usage for identity columns, now and for future tables.
grant usage on schema public to authenticated;
grant select on all tables in schema public to authenticated;
alter default privileges in schema public grant select on tables to authenticated;
grant usage on all sequences in schema public to authenticated;
alter default privileges in schema public grant usage on sequences to authenticated;

-- users profile table: world-readable (public profiles later); no
-- direct writes — rows appear only via the signup trigger. Owners may
-- update their own handle.
create policy "own profile update" on users
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
grant update (handle) on users to authenticated;
