-- 027d follow-up: the public ship view names its owner — "shared
-- loadout by <handle>". The handle is the public-facing name users
-- already carry (00016); nothing else about the account is exposed.

create or replace function shared_ship(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'ship', jsonb_build_object(
      'vehicle_uuid', f.vehicle_uuid,
      'name', f.name,
      'recorded_build', f.recorded_build
    ),
    'owner', u.handle,
    'loadout', coalesce((
      select jsonb_agg(jsonb_build_object(
        'slot_key', l.slot_key,
        'item_uuid', l.item_uuid,
        'quality', l.quality
      ) order by l.slot_key)
      from fleet_loadout l
      where l.ship_id = f.id
    ), '[]'::jsonb)
  )
  from fleet_share s
  join fleet f on f.id = s.ship_id
  left join users u on u.id = f.user_id
  where s.slug = p_slug;
$$;
