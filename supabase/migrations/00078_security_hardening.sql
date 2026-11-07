-- 00078: security hardening (038, 2026-11-04). The pre-open-source
-- whitebox audit (docs/security-audit-2026-11-04.md) confirmed the
-- RLS + SECURITY DEFINER model holds and found its gaps where UPDATE
-- policies were narrower than their INSERT policies, where client-
-- authored data had no bounds, and where caps lived in the client
-- only. Each block below names the audit id it closes.

-- ======================================================= caps =======
-- [M5, INFO] Row caps as BEFORE INSERT row triggers, not policy
-- subqueries: a row-level BEFORE trigger sees the rows the same
-- statement already inserted, a policy subquery does not — so a
-- batched insert walks past a policy-enforced count. One generic
-- trigger: (column, cap, user-facing message). SECURITY DEFINER so the
-- count bypasses RLS and never recurses into the table's own policies
-- (00074's lesson). The message is user-facing: the web app surfaces
-- mutation errors verbatim.
create function assert_row_cap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text := to_jsonb(new) ->> tg_argv[0];
  v_count integer;
begin
  -- a null key is somebody else's row kind (an org lens has no user_id)
  if v_key is null then
    return new;
  end if;
  execute format('select count(*) from %I where %I::text = $1', tg_table_name, tg_argv[0])
    into v_count using v_key;
  if v_count >= tg_argv[1]::integer then
    raise exception '%', tg_argv[2];
  end if;
  return new;
end;
$$;
revoke execute on function assert_row_cap() from public, anon, authenticated;

create trigger lenses_cap before insert on lenses
  for each row execute function assert_row_cap('user_id', '5', 'Lens cap reached: up to five lenses per account.');
create trigger lens_rules_cap before insert on lens_rules
  for each row execute function assert_row_cap('lens_id', '30', 'Rule cap reached: up to thirty rules per lens.');
create trigger lens_shares_cap before insert on lens_shares
  for each row execute function assert_row_cap('lens_id', '10', 'Share-link cap reached: up to ten links per lens.');
create trigger org_contributions_cap before insert on org_contributions
  for each row execute function assert_row_cap('member_id', '1000', 'Contribution cap reached: a membership publishes at most a thousand pool rows.');
create trigger org_wishlist_cap before insert on org_wishlist
  for each row execute function assert_row_cap('org_id', '200', 'Wishlist cap reached: up to two hundred entries per organisation.');

-- the two counts that lived inside their own table's policy move
-- behind probes (the shape that "infinite recursion detected" is one
-- select-policy sublink away from)
create function org_live_invite_count(p_org_id bigint)
returns integer
language sql stable security definer
set search_path = public
as $$
  select count(*)::integer from org_invites
   where org_id = p_org_id and expires_at > now();
$$;
revoke all on function org_live_invite_count (bigint) from public;
grant execute on function org_live_invite_count (bigint) to authenticated;

create function org_open_pledge_count(p_org_id bigint)
returns integer
language sql stable security definer
set search_path = public
as $$
  select count(*)::integer from org_pledges
   where org_id = p_org_id and user_id = auth.uid() and status = 'pledged';
$$;
revoke all on function org_open_pledge_count (bigint) from public;
grant execute on function org_open_pledge_count (bigint) to authenticated;

drop policy "owners mint" on org_invites;
create policy "owners mint" on org_invites
  for insert to authenticated
  with check (
    is_org_owner(org_id)
    and created_by = (select auth.uid())
    and org_live_invite_count(org_id) < 10
  );

-- ================================================ org pledges =======
-- [H1] The pledger's UPDATE reached org_id/entry_id: a pledge could be
-- re-homed into any org, then handed over and confirmed there. Only
-- the two columns the app edits stay writable.
-- [L7] Lifecycle stamps are the SECDEF doors' to set, never the
-- pledger's on insert.
revoke update on org_pledges from authenticated;
grant update (quality, quantity) on org_pledges to authenticated;

drop policy "contributors pledge" on org_pledges;
create policy "contributors pledge" on org_pledges
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pledged'
    and handed_over_at is null
    and confirmed_at is null
    and confirmed_by is null
    and exists (select 1 from org_members m
                 where m.org_id = org_pledges.org_id
                   and m.user_id = (select auth.uid())
                   and m.lens_id is not null)
    and exists (select 1 from org_wishlist w
                 where w.id = entry_id and w.org_id = org_pledges.org_id)
    and org_open_pledge_count(org_id) < 50
  );

-- [L7] a lead who has since left the org no longer confirms; the
-- owner fallback (00075) carries, exactly as for a null lead
create or replace function confirm_pledge(p_pledge_id bigint)
returns org_pledges
language plpgsql security definer
set search_path = public
as $$
declare
  v_pledge org_pledges;
  v_lead uuid;
begin
  select * into v_pledge from org_pledges where id = p_pledge_id for update;
  if not found then
    raise exception 'pledge not found';
  end if;
  select coalesce(w.lead_user_id, o.default_lead_user_id) into v_lead
    from org_wishlist w join orgs o on o.id = w.org_id
   where w.id = v_pledge.entry_id;
  if v_lead is not null
     and not exists (select 1 from org_members m
                      where m.org_id = v_pledge.org_id and m.user_id = v_lead) then
    v_lead := null;
  end if;
  if v_lead is not null then
    if v_lead <> auth.uid() then
      raise exception 'only the entry''s wishlist lead confirms deliveries';
    end if;
  elsif not exists (select 1 from org_members m
                     where m.org_id = v_pledge.org_id
                       and m.user_id = auth.uid()
                       and m.role = 'owner') then
    raise exception 'no lead is set — an org owner confirms deliveries';
  end if;
  if v_pledge.status <> 'handed_over' then
    raise exception 'pledge is %, not handed over', v_pledge.status;
  end if;
  update org_pledges
     set status = 'confirmed', confirmed_at = now(), confirmed_by = auth.uid()
   where id = p_pledge_id
  returning * into v_pledge;
  return v_pledge;
end;
$$;

-- [L7] a lead pointer names a member of that org, or nobody
drop policy "owners update" on orgs;
create policy "owners update" on orgs
  for update to authenticated
  using (is_org_owner(id))
  with check (
    is_org_owner(id)
    and (default_lead_user_id is null
         or exists (select 1 from org_members m
                     where m.org_id = id and m.user_id = default_lead_user_id))
  );

drop policy "owners write" on org_wishlist;
create policy "owners write" on org_wishlist
  for insert to authenticated
  with check (
    is_org_owner(org_id)
    and created_by = (select auth.uid())
    and (lead_user_id is null
         or exists (select 1 from org_members m
                     where m.org_id = org_wishlist.org_id and m.user_id = lead_user_id))
  );
drop policy "owners update" on org_wishlist;
create policy "owners update" on org_wishlist
  for update to authenticated
  using (is_org_owner(org_id))
  with check (
    is_org_owner(org_id)
    and (lead_user_id is null
         or exists (select 1 from org_members m
                     where m.org_id = org_wishlist.org_id and m.user_id = lead_user_id))
  );

-- ========================================== org contributions =======
-- [M1] The reconciler upserts (ON CONFLICT DO UPDATE sets every
-- column), so the UPDATE grant stays table-wide; the UPDATE policy now
-- carries the insert's contributor gate, so a row cannot be moved onto
-- a lens-less (viewer) membership.
drop policy "own rows update" on org_contributions;
create policy "own rows update" on org_contributions
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from org_members m
                 where m.id = member_id and m.lens_id is not null)
  );

-- ====================================================== lenses =======
-- [M2] "own rows" (00062) and "org lens owner update" (00072) are
-- permissive policies, so Postgres ORs their WITH CHECKs: an org owner
-- could flip a lens between user_id and org_id, past the org cap or
-- out from under co-owners. The app edits two columns.
revoke update on lenses from authenticated;
grant update (name, position) on lenses to authenticated;

-- [L15] a personal share link stays the minter's only while the lens
-- is theirs (an org link is the org policies' business, 00072)
drop policy "own rows" on lens_shares;
create policy "own rows" on lens_shares
  for all to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from lenses l
                 where l.id = lens_id and l.user_id = (select auth.uid()))
  )
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from lenses l
                 where l.id = lens_id and l.user_id = (select auth.uid()))
  );

-- [L8] the org-lens count serves the owner-side insert policy only
create or replace function org_lens_count(p_org_id bigint)
returns integer
language sql stable security definer
set search_path = public
as $$
  select case when is_org_member(p_org_id)
              then (select count(*)::integer from lenses where org_id = p_org_id)
         end;
$$;

-- ================================================== magnitudes =======
-- [H3] numeric accepts 1e400; PostgREST serialises it as a bare
-- 401-digit number; JSON.parse makes Infinity; every org owner's
-- reconciler then PATCHes forever. A billion of anything is plenty.
alter table org_contributions add constraint org_contributions_quantity_sane
  check (quantity <= 1000000000);
alter table org_pledges add constraint org_pledges_quantity_sane
  check (quantity <= 1000000000);
alter table lens_rules add constraint lens_rules_max_quantity_sane
  check (max_quantity is null or max_quantity <= 1000000000);
alter table holdings add constraint holdings_quantity_sane
  check (quantity <= 1000000000) not valid;

-- ================================================= slugs & codes =====
-- [H2] client-minted base64url only (makeSlug: 9 random bytes); a
-- slug with path syntax in it was an admin-console traversal
alter table lens_shares add constraint lens_shares_slug_charset
  check (slug ~ '^[A-Za-z0-9_-]+$');
alter table fleet_share add constraint fleet_share_slug_charset
  check (slug ~ '^[A-Za-z0-9_-]+$');
alter table org_invites add constraint org_invites_code_charset
  check (code ~ '^[A-Za-z0-9_-]+$');

-- ================================================= text bounds =======
-- [M4] rendered to other users and to anonymous readers; NOT VALID so
-- an existing long row never blocks the migration — the bound bites on
-- that row's next write
-- (prod pre-flight 2026-11-04 found one account whose provider sent an
-- empty name — it gets the id-tail handle the signup trigger now uses)
update users set handle = left(id::text, 8) where char_length(trim(handle)) = 0;
alter table users add constraint users_handle_len
  check (char_length(handle) between 1 and 64) not valid;
alter table fleet add constraint fleet_name_len
  check (char_length(name) <= 80) not valid;
alter table craft_presets add constraint craft_presets_name_len
  check (name is null or char_length(name) <= 80) not valid;
alter table locker_kits add constraint locker_kits_name_len
  check (char_length(name) <= 80) not valid;
alter table transits add constraint transits_carrier_len
  check (char_length(carrier) <= 80) not valid;
alter table trades add constraint trades_peer_handle_len
  check (char_length(peer_handle) <= 80) not valid;
alter table user_settings add constraint user_settings_value_len
  check (char_length(value) <= 16384) not valid;
-- the ship snapshot is anon-served through shared_ship(): same cap as
-- lens_shares.payload (00065)
alter table fleet_share add constraint fleet_share_payload_size
  check (payload is null or pg_column_size(payload) <= 65536) not valid;

-- [L10] the sink token is a bearer credential; the client mints 64 hex
-- chars, a hand-set one-character token is not allowed
alter table integrations add constraint integrations_sink_token_len
  check (char_length(sink_token) >= 32);
alter table integration_events add constraint integration_events_bounds
  check (char_length(event_id) <= 128 and char_length(event) <= 64 and char_length(kind) <= 32)
  not valid;

-- [L4] a handle never derives from the e-mail address; empty provider
-- names fall through instead of becoming '' (the new length check
-- would reject the signup insert otherwise)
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
    left(coalesce(
      nullif(trim(new.raw_user_meta_data -> 'custom_claims' ->> 'global_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'global_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'preferred_username'), ''),
      left(new.id::text, 8)
    ), 64)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ============================================ child-row FKs ==========
-- [L1] FK checks run as the table owner and bypass RLS, so a child row
-- could reference another user's parent (an existence oracle over
-- sequential ids, and a cross-user trigger ripple). Every child column
-- that names a user-owned row now proves ownership in WITH CHECK.
drop policy "own rows via ship" on fleet_loadout;
create policy "own rows via ship" on fleet_loadout
  for all to authenticated
  using (exists (select 1 from fleet f where f.id = ship_id and f.user_id = (select auth.uid())))
  with check (
    exists (select 1 from fleet f where f.id = ship_id and f.user_id = (select auth.uid()))
    and (holding_id is null
         or exists (select 1 from holdings h where h.id = holding_id and h.user_id = (select auth.uid())))
  );

drop policy "own rows via kit" on locker_slots;
create policy "own rows via kit" on locker_slots
  for all to authenticated
  using (exists (select 1 from locker_kits k
                  where k.id = kit_id and k.user_id = (select auth.uid())))
  with check (
    exists (select 1 from locker_kits k
             where k.id = kit_id and k.user_id = (select auth.uid()))
    and (holding_id is null
         or exists (select 1 from holdings h where h.id = holding_id and h.user_id = (select auth.uid())))
  );

drop policy "own rows" on trades;
create policy "own rows" on trades
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (transit_id is null
         or exists (select 1 from transits t where t.id = transit_id and t.user_id = (select auth.uid())))
  );

drop policy "own rows" on wishlist_entries;
create policy "own rows" on wishlist_entries
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (preset_id is null
         or exists (select 1 from craft_presets p where p.id = preset_id and p.user_id = (select auth.uid())))
  );

drop policy "own rows" on craft_log;
create policy "own rows" on craft_log
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (wishlist_entry_id is null
         or exists (select 1 from wishlist_entries e
                     where e.id = wishlist_entry_id and e.user_id = (select auth.uid())))
  );

-- ================================================ users table =======
-- [L3] the app resolves handles by id; nobody needs the directory's
-- created_at (it told who was inside the 48h share cooldown)
revoke select on users from authenticated;
grant select (id, handle) on users to authenticated;

-- [L2] the audit trail has no FK by design; account deletion takes it
-- along (00016 did exactly this for the dev user)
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
  delete from public.holding_changes where user_id = uid;
  delete from public.users where id = uid;
  if to_regclass('auth.users') is not null then
    execute 'delete from auth.users where id = $1' using uid;
  end if;
end;
$$;

-- ============================================ function hygiene =======
-- [L9] craft_item's 8-arg signature (00054) was a new function with
-- default PUBLIC execute; the preset guard trigger likewise. Inert
-- (invoker + no anon grants), closed for the record.
revoke execute on function craft_item(uuid, smallint, uuid, text, jsonb, jsonb, bigint, uuid)
  from public, anon;
grant execute on function craft_item(uuid, smallint, uuid, text, jsonb, jsonb, bigint, uuid)
  to authenticated;
revoke execute on function craft_presets_guard_open_wishes() from public, anon, authenticated;

-- 00043 declared these three policy-less (seller handles stay
-- server-side); 00061's blanket SELECT grant was inert and is dropped
-- so intent and grants agree
revoke select on market_listings, market_listing_observations, market_sellers
  from anon, authenticated;
