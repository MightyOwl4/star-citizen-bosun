-- 00062: Lenses (feature 021, 2026-10-23). A lens is a named, saved
-- selection over the player's OWN stock — a pure outbound filter:
-- include/exclude rules with quality windows and caps, plus per-lens
-- reserves ("expose the rest, keep 0.5 of the q970 for me"). Lenses
-- never interact with each other; exposure is computed client-side by
-- the same allocator family that runs the wishlist (the engine is TS
-- by architecture — docs/lenses-orgs-feasibility.md). The only thing
-- the server ever stores about what a lens exposes is the share-link
-- snapshot below, and that is client-computed advisory data.
--
-- lens_share is born in the FINAL fleet_share shape (00051 snapshot +
-- 00052 tombstone, lessons pre-baked): one row per lens, a stable
-- slug, a frozen jsonb payload of what the lens exposed at share
-- time, stop = payload dropped + revoked_at stamped (the slug and the
-- URL survive), re-share revives the same link. Deleting the lens
-- cascades the row away. Anonymous readers go through shared_lens()
-- only — slugs stay unenumerable.

create table lenses (
  id bigint generated always as identity primary key,
  user_id uuid not null references users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  -- display order only; 022's org drain order lives on the membership
  position integer not null default 0,
  created_at timestamptz not null default now(),
  -- composite FK target for 022's org_members.lens_id: guarantees an
  -- org-assigned lens belongs to the assigning member
  unique (id, user_id)
);
create index lenses_by_user on lenses (user_id);

alter table lenses enable row level security;
create policy "own rows" on lenses
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on lenses to authenticated;

create table lens_rules (
  id bigint generated always as identity primary key,
  lens_id bigint not null references lenses (id) on delete cascade,
  kind text not null check (kind in ('include', 'exclude', 'reserve')),
  -- material-or-item, version-free as holdings; NULL = everything.
  -- No catalog FK, as always (catalog rows are per-version snapshots).
  subject_uuid uuid,
  quality_min smallint check (quality_min between 0 and 1000),
  quality_max smallint check (quality_max between 0 and 1000),
  -- include: exposure cap · reserve: withheld quantity
  max_quantity numeric check (max_quantity > 0),
  unit text check (unit in ('scu', 'count')),
  -- rule precedence within the lens (top to bottom, as read)
  position integer not null default 0,
  check (quality_min is null or quality_max is null or quality_min <= quality_max)
);
create index lens_rules_by_lens on lens_rules (lens_id);

alter table lens_rules enable row level security;
create policy "own rows via lens" on lens_rules
  for all to authenticated
  using (exists (select 1 from lenses l
                  where l.id = lens_id and l.user_id = (select auth.uid())))
  with check (exists (select 1 from lenses l
                       where l.id = lens_id and l.user_id = (select auth.uid())));
grant select, insert, update, delete on lens_rules to authenticated;

create table lens_share (
  lens_id bigint primary key references lenses (id) on delete cascade,
  user_id uuid not null default auth.uid(),
  -- client-generated, 12 chars of base64url entropy (~72 bits)
  slug text not null unique check (char_length(slug) between 8 and 64),
  -- frozen exposure rows, client-computed; null while sharing is
  -- stopped (tombstone). Size-capped: this is an anon-served blob.
  payload jsonb check (payload is null or pg_column_size(payload) <= 65536),
  snapshot_at timestamptz not null default now(),
  game_version_id bigint references game_versions (id),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

alter table lens_share enable row level security;
create policy "own rows" on lens_share
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from lenses l
                 where l.id = lens_id and l.user_id = (select auth.uid()))
  );
grant select, insert, update, delete on lens_share to authenticated;

-- create-or-refresh: a new lens gets the caller's fresh slug, an
-- existing link keeps its stored slug and takes the new snapshot
-- (00051's share_ship idiom — but the snapshot arrives FROM the
-- client, because exposure is computed by the TS engine). Security
-- invoker: RLS screens lens ownership.
create function share_lens(
  p_lens_id bigint, p_game_version_id bigint, p_slug text, p_payload jsonb
) returns lens_share
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_row lens_share;
begin
  if p_payload is null then
    raise exception 'share_lens: payload required';
  end if;
  insert into lens_share (lens_id, slug, game_version_id, payload, snapshot_at)
  values (p_lens_id, p_slug, p_game_version_id, p_payload, now())
  on conflict (lens_id) do update
    set game_version_id = excluded.game_version_id,
        payload = excluded.payload,
        snapshot_at = excluded.snapshot_at,
        revoked_at = null
  returning * into v_row;
  return v_row;
end;
$$;
revoke all on function share_lens (bigint, bigint, text, jsonb) from public;
grant execute on function share_lens (bigint, bigint, text, jsonb) to authenticated;

-- the public read: the frozen payload + the live owner handle, a
-- tombstone marker while sharing is stopped, null when the slug never
-- existed (or the lens is gone)
create function shared_lens(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case
    when s.revoked_at is not null or s.payload is null then
      jsonb_build_object('revoked', true)
    else
      s.payload || jsonb_build_object(
        'revoked', false,
        'owner', u.handle,
        'snapshot_at', s.snapshot_at,
        'game_version', case when v.id is null then null else jsonb_build_object(
          'id', v.id, 'channel', v.channel, 'build', v.build
        ) end
      )
  end
  from lens_share s
  left join users u on u.id = s.user_id and s.revoked_at is null
  left join game_versions v on v.id = s.game_version_id
  where s.slug = p_slug;
$$;
revoke all on function shared_lens (text) from public;
grant execute on function shared_lens (text) to anon, authenticated;
