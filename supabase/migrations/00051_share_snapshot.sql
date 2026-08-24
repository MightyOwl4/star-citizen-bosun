-- 00051: share links freeze a snapshot (027e, 2026-08-24).
-- 00048 served live data: a link posted on Discord changed under its
-- readers with every edit, and the public view rendered crafted parts
-- from their average quality against whatever catalog the VISITOR had
-- selected. Now share_ship() freezes {ship, loadout incl. slot mix}
-- with the owner's catalog version; the same call refreshes an
-- existing link in place (same slug). shared_ship() returns the frozen
-- payload plus the live owner handle, the pinned version and the
-- snapshot time. Nothing but the payload leaves the account.

alter table fleet_share
  add column game_version_id bigint references game_versions (id),
  add column payload jsonb,
  add column snapshot_at timestamptz;

-- what a share freezes; RLS on fleet / fleet_loadout /
-- holding_slot_qualities scopes it to the caller's own ship
create or replace function ship_snapshot(p_ship_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'ship', jsonb_build_object(
      'vehicle_uuid', f.vehicle_uuid,
      'name', f.name,
      'recorded_build', f.recorded_build
    ),
    'loadout', coalesce((
      select jsonb_agg(jsonb_build_object(
        'slot_key', l.slot_key,
        'item_uuid', l.item_uuid,
        'quality', l.quality,
        'slots', (
          select jsonb_agg(jsonb_build_object('ordinal', q.slot_ordinal, 'quality', q.quality)
                           order by q.slot_ordinal)
          from holding_slot_qualities q
          where q.holding_id = l.holding_id
        )
      ) order by l.slot_key)
      from fleet_loadout l
      where l.ship_id = f.id
    ), '[]'::jsonb)
  )
  from fleet f
  where f.id = p_ship_id;
$$;
revoke all on function ship_snapshot (uuid) from public;
grant execute on function ship_snapshot (uuid) to authenticated;

-- create-or-refresh: keeps the slug, replaces the snapshot
create or replace function share_ship(p_ship_id uuid, p_game_version_id bigint, p_slug text)
returns fleet_share
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_snapshot jsonb := ship_snapshot(p_ship_id);
  v_row fleet_share;
begin
  if v_snapshot is null then
    raise exception 'share_ship: no such ship';
  end if;
  insert into fleet_share (ship_id, slug, game_version_id, payload, snapshot_at)
  values (p_ship_id, p_slug, p_game_version_id, v_snapshot, now())
  on conflict (ship_id) do update
    set game_version_id = excluded.game_version_id,
        payload = excluded.payload,
        snapshot_at = excluded.snapshot_at
  returning * into v_row;
  return v_row;
end;
$$;
revoke all on function share_ship (uuid, bigint, text) from public;
grant execute on function share_ship (uuid, bigint, text) to authenticated;

-- existing links: freeze what they show today against the latest
-- complete LIVE catalog (the migrator bypasses RLS)
update fleet_share s
   set payload = ship_snapshot(s.ship_id),
       game_version_id = (
         select id from game_versions
         where channel = 'LIVE' and status = 'complete'
         order by id desc limit 1
       ),
       snapshot_at = s.created_at;

alter table fleet_share
  alter column payload set not null,
  alter column snapshot_at set not null;

create or replace function shared_ship(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select s.payload || jsonb_build_object(
    'owner', u.handle,
    'snapshot_at', s.snapshot_at,
    'game_version', case when v.id is null then null else jsonb_build_object(
      'id', v.id, 'channel', v.channel, 'build', v.build
    ) end
  )
  from fleet_share s
  left join users u on u.id = s.user_id
  left join game_versions v on v.id = s.game_version_id
  where s.slug = p_slug;
$$;
revoke all on function shared_ship (text) from public;
grant execute on function shared_ship (text) to anon, authenticated;
