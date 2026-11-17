-- 00084 (044): a PERSONAL lens share link may carry its exposed boxes
-- (042/043) so a visitor — a UEX buyer, typically — sees what they
-- would collect. Explicit opt-in per link; the payload rows gain an
-- optional `boxes` array (client-computed like the rest, inside the
-- existing 64 KB cap). Org links never set it (no switch on the org
-- page). shared_lens() returns the flag so the page can show its
-- "click on any cell for box availability" note.

alter table lens_shares add column with_boxes boolean not null default false;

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
  select u.handle into v_owner from users u where u.id = s.user_id;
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
