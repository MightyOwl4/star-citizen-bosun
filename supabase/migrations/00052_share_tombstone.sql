-- 00052: stopping a share leaves a tombstone (027e follow-up, 2026-08-25).
-- 00048 deleted the row, so a link posted anywhere read "revoked or
-- never existed" — a broken-link feel, and a re-share minted a new URL.
-- Now "stop sharing" drops the payload and stamps revoked_at; the slug
-- survives, the public page says "this <model> loadout is no longer
-- shared" (model only — no title, no handle, no loadout), and sharing
-- again revives the SAME link. Deleting the ship still cascades the
-- row away: nothing left to name.

alter table fleet_share
  alter column payload drop not null,
  add column vehicle_uuid uuid,
  add column revoked_at timestamptz;

update fleet_share s
   set vehicle_uuid = f.vehicle_uuid
  from fleet f
 where f.id = s.ship_id;

alter table fleet_share alter column vehicle_uuid set not null;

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
  insert into fleet_share (ship_id, slug, game_version_id, payload, snapshot_at, vehicle_uuid)
  values (p_ship_id, p_slug, p_game_version_id, v_snapshot, now(),
          (v_snapshot->'ship'->>'vehicle_uuid')::uuid)
  on conflict (ship_id) do update
    set game_version_id = excluded.game_version_id,
        payload = excluded.payload,
        snapshot_at = excluded.snapshot_at,
        vehicle_uuid = excluded.vehicle_uuid,
        revoked_at = null
  returning * into v_row;
  return v_row;
end;
$$;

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
        'owner', u.handle,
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
