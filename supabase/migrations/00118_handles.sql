-- 00118: a handle is the player's own choice (066, audit 2026-12-18
-- F-10).
--
-- Until now the handle was whatever name the sign-in provider sent. For
-- Discord that is a nickname. For Google it is, as a rule, the person's
-- real name — and the handle is what a share link says ("shared stock
-- by …"), what every member of an org sees, and what ANY signed-in
-- account could list for every user ("public read … using (true)").
-- Nothing in the app let anyone change it.
--
-- Owner's decision (2026-12-18): ask, and suggest the in-game name or a
-- nickname instead of the real one. So:
--   * a handle is either chosen or not (`handle_chosen`);
--   * a Discord sign-up arrives chosen, with the Discord name;
--   * any other sign-up arrives with the id tail and NOT chosen;
--   * the accounts whose handle is their Google name today are marked
--     not chosen, and keep the name until they answer;
--   * until a handle is chosen, the public share pages name no owner;
--   * a handle is readable by its owner and by people who share an org
--     with them — nobody else.
-- The web app asks at the next visit and has a field in Settings.

alter table users add column handle_chosen boolean not null default true;
grant select (handle_chosen) on users to authenticated;

-- the accounts whose handle IS their Google name. auth.identities is
-- hosted Supabase's; a local database has no such table and no such
-- accounts.
do $$
begin
  if to_regclass('auth.identities') is not null then
    execute $q$
      update public.users u set handle_chosen = false
       where exists (
         select 1 from auth.identities i
          where i.user_id = u.id and i.provider = 'google'
            and u.handle in (i.identity_data ->> 'full_name', i.identity_data ->> 'name'))
    $q$;
  end if;
end;
$$;

-- ---- writing a handle is choosing it ----------------------------------
-- The client's grant stays `update (handle)`: the flag follows the
-- write, so "keep the one I have" is the same update with the same
-- text. The rule for a handle the player types is tighter than the
-- 1..64 a provider name is allowed (00078): 2 to 32 characters, one
-- line, no control characters.
create function users_handle_chosen()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.handle := btrim(regexp_replace(new.handle, '\s+', ' ', 'g'));
  if char_length(new.handle) < 2 or char_length(new.handle) > 32 then
    raise exception 'A handle is 2 to 32 characters.';
  end if;
  if new.handle ~ '[[:cntrl:]]' then
    raise exception 'A handle is plain text on one line.';
  end if;
  new.handle_chosen := true;
  return new;
end;
$$;
revoke execute on function users_handle_chosen () from public, anon, authenticated;
create trigger users_handle_chosen before update of handle on users
  for each row execute function users_handle_chosen();

-- ---- who may read a handle --------------------------------------------
-- 00006's "public read … using (true)" let every signed-in account
-- page through all ids and handles. The app reads other people's
-- handles in one place: an org's roster. org_members' own read rule is
-- the is_org_member probe, so the subquery sees exactly the caller's
-- orgs and never recurses into users.
drop policy "public read" on users;
create policy "self and org-mates read" on users
  for select to authenticated
  using (
    id = (select auth.uid())
    or exists (select 1
                 from org_members mine
                 join org_members theirs on theirs.org_id = mine.org_id
                where mine.user_id = (select auth.uid())
                  and theirs.user_id = users.id)
  );

-- ---- sign-up -----------------------------------------------------------
-- Only Discord's name is taken, in 00078's order. Everybody else gets
-- the id tail and is asked.
create or replace function handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if new.raw_app_meta_data ->> 'provider' = 'discord' then
    v_name := coalesce(
      nullif(trim(new.raw_user_meta_data -> 'custom_claims' ->> 'global_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'global_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'preferred_username'), '')
    );
  end if;
  insert into public.users (id, handle, handle_chosen)
  values (new.id, left(coalesce(v_name, left(new.id::text, 8)), 64), v_name is not null)
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke execute on function handle_new_auth_user () from public, anon, authenticated;

-- ---- the public doors name an owner only once the handle is chosen ----
-- 00052's function, with the one line changed.
create or replace function shared_ship(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case
    when s.revoked_at is not null or s.payload is null then
      jsonb_build_object('revoked', true, 'vehicle_uuid', s.vehicle_uuid)
    else
      s.payload || jsonb_build_object(
        'revoked', false,
        'owner', case when u.handle_chosen then u.handle end,
        'snapshot_at', s.snapshot_at,
        'game_version', case when v.id is null then null else jsonb_build_object(
          'id', v.id, 'channel', v.channel, 'build', v.build
        ) end
      )
  end
  from fleet_share s
  left join users u on u.id = s.user_id and s.revoked_at is null
  left join game_versions v on v.id = s.game_version_id
  where s.slug = p_slug;
$$;
revoke all on function shared_ship (text) from public;
grant execute on function shared_ship (text) to anon, authenticated;

-- 00084's function, with the one line changed.
create or replace function shared_lens(p_slug text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  s lens_shares;
  v_org_id bigint;
  v_org_name text;
  v_owner text;
  v_is_owner boolean;
  v_version jsonb;
begin
  select * into s from lens_shares where slug = p_slug;
  if not found then
    return null;
  end if;
  select l.org_id, o.name into v_org_id, v_org_name
    from lenses l left join orgs o on o.id = l.org_id
   where l.id = s.lens_id;
  -- the draft gate: a draft org's links are dark, not dead — they
  -- revive when the org has two contributing members again
  if v_org_id is not null and org_contributor_count(v_org_id) < 2 then
    return jsonb_build_object('draft', true);
  end if;
  if s.consumed_at is not null then
    return jsonb_build_object('consumed', true);
  end if;
  v_is_owner := (select auth.uid()) is not distinct from s.user_id
    or (v_org_id is not null and exists (
         select 1 from org_members m
          where m.org_id = v_org_id and m.user_id = auth.uid()
            and m.role = 'owner'));
  if s.one_off and not v_is_owner then
    update lens_shares set consumed_at = now()
      where id = s.id and consumed_at is null;
    if not found then
      -- a concurrent read burned it first
      return jsonb_build_object('consumed', true);
    end if;
  end if;
  -- a handle nobody chose is not shown to strangers
  select case when u.handle_chosen then u.handle end into v_owner
    from users u where u.id = s.user_id;
  select jsonb_build_object('id', v.id, 'channel', v.channel, 'build', v.build)
    into v_version from game_versions v where v.id = s.game_version_id;
  return s.payload || jsonb_build_object(
    'consumed', false,
    'name', s.name,
    'description', s.description,
    'live', s.live,
    'one_off', s.one_off,
    'owner_view', v_is_owner,
    -- an org link speaks with the org's voice; the minter stays the
    -- technical owner
    'owner', case when v_org_name is null then v_owner else v_org_name end,
    'org', v_org_name is not null,
    'discord', case when s.discord_id is null then null
      else jsonb_build_object('id', s.discord_id, 'name', s.discord_name) end,
    'recorded_build', s.recorded_build,
    -- 044: boxes ride the payload rows only when the owner opted in
    'with_boxes', s.with_boxes and v_org_id is null,
    'snapshot_at', s.snapshot_at,
    'game_version', v_version
  );
end;
$$;
revoke all on function shared_lens (text) from public;
grant execute on function shared_lens (text) to anon, authenticated;
