-- 00072: Org lenses + draft-aware share links (022, 2026-10-24). An
-- org lens is a row in the SAME lenses table — org_id instead of
-- user_id (XOR) — so the rule chain, the engine, lens_shares and the
-- editor componentry are all reused, never duplicated. Owners manage
-- them (any owner — co-ownership means no single gatekeeper), members
-- read them. Up to 5 per org (same as the personal cap — shop lenses
-- with different focus, signed off 2026-10-24).
--
-- DRAFT GATE: a draft org (fewer than two contributing members) mints
-- no share links, and its EXISTING links stop resolving — computed
-- live in shared_lens(), so bootstrap-then-kick yields nothing and a
-- recovered org's links come back by themselves.

alter table lenses alter column user_id drop not null;
alter table lenses add column org_id bigint references orgs (id) on delete cascade;
alter table lenses add constraint lenses_one_owner
  check ((user_id is null) <> (org_id is null));
create index lenses_by_org on lenses (org_id) where org_id is not null;

-- org-lens policies sit beside 00062's "own rows" (permissive OR; the
-- own-rows policy never matches a null user_id). Per-command, because
-- the insert cap must not leak into update's with check.
create policy "org lens member read" on lenses
  for select to authenticated
  using (org_id is not null and is_org_member(org_id));
create policy "org lens owner insert" on lenses
  for insert to authenticated
  with check (
    org_id is not null and is_org_owner(org_id)
    and (select count(*) from lenses l2 where l2.org_id = lenses.org_id) < 5
  );
create policy "org lens owner update" on lenses
  for update to authenticated
  using (org_id is not null and is_org_owner(org_id))
  with check (org_id is not null and is_org_owner(org_id));
create policy "org lens owner delete" on lenses
  for delete to authenticated
  using (org_id is not null and is_org_owner(org_id));

create policy "org lens rules member read" on lens_rules
  for select to authenticated
  using (exists (select 1 from lenses l
                  where l.id = lens_id and l.org_id is not null
                    and is_org_member(l.org_id)));
create policy "org lens rules owner insert" on lens_rules
  for insert to authenticated
  with check (exists (select 1 from lenses l
                       where l.id = lens_id and l.org_id is not null
                         and is_org_owner(l.org_id)));
create policy "org lens rules owner update" on lens_rules
  for update to authenticated
  using (exists (select 1 from lenses l
                  where l.id = lens_id and l.org_id is not null
                    and is_org_owner(l.org_id)))
  with check (exists (select 1 from lenses l
                       where l.id = lens_id and l.org_id is not null
                         and is_org_owner(l.org_id)));
create policy "org lens rules owner delete" on lens_rules
  for delete to authenticated
  using (exists (select 1 from lenses l
                  where l.id = lens_id and l.org_id is not null
                    and is_org_owner(l.org_id)));

-- org-lens share links: ANY owner manages every link (live payloads
-- are refreshed by whichever owner's client is awake — last writer
-- wins, they all compute from the same pool). Minting takes a
-- non-draft org; existing links of a re-drafted org are gated in
-- shared_lens(), not deleted.
create policy "org lens shares owner read" on lens_shares
  for select to authenticated
  using (exists (select 1 from lenses l
                  where l.id = lens_id and l.org_id is not null
                    and is_org_owner(l.org_id)));
create policy "org lens shares owner insert" on lens_shares
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from lenses l
                 where l.id = lens_id and l.org_id is not null
                   and is_org_owner(l.org_id)
                   and org_contributor_count(l.org_id) >= 2)
  );
create policy "org lens shares owner update" on lens_shares
  for update to authenticated
  using (exists (select 1 from lenses l
                  where l.id = lens_id and l.org_id is not null
                    and is_org_owner(l.org_id)))
  with check (exists (select 1 from lenses l
                       where l.id = lens_id and l.org_id is not null
                         and is_org_owner(l.org_id)));
create policy "org lens shares owner delete" on lens_shares
  for delete to authenticated
  using (exists (select 1 from lenses l
                  where l.id = lens_id and l.org_id is not null
                    and is_org_owner(l.org_id)));

-- shared_lens grows the draft gate and the org voice; the one-off burn
-- spares any ORG OWNER's open, not just the minter's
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
    'snapshot_at', s.snapshot_at,
    'game_version', v_version
  );
end;
$$;
