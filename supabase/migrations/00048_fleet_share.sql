-- Ship share links (feature 027d): a public, revocable link to one
-- ship + its loadout. One row per ship — sharing again reuses the
-- stored slug; revoking deletes the row (a later share mints a fresh
-- slug, so old links stay dead). Anonymous readers never touch the
-- tables: shared_ship(slug) is the only door, which also means slugs
-- cannot be enumerated through PostgREST.

create table fleet_share (
  ship_id uuid primary key references fleet (id) on delete cascade,
  user_id uuid not null default auth.uid(),
  -- client-generated, 12 chars of base64url entropy (~72 bits)
  slug text not null unique check (char_length(slug) between 8 and 64),
  created_at timestamptz not null default now()
);

alter table fleet_share enable row level security;
create policy "own rows" on fleet_share
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from fleet f where f.id = ship_id and f.user_id = (select auth.uid()))
  );
grant select, insert, update, delete on fleet_share to authenticated;

-- ---- the public read: one ship + its loadout by slug; null when the
-- slug does not resolve (revoked or never existed).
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
  where s.slug = p_slug;
$$;

revoke all on function shared_ship (text) from public;
grant execute on function shared_ship (text) to anon, authenticated;
