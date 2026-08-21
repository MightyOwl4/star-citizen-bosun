-- 00042: upsert_holding() — the merge-on-entry write becomes ONE
-- atomic statement. The client-side read-then-write merge (FR-008)
-- lived in THREE copies (add-holding, cargo→holdings merge, refinery
-- transfer) and could double-write under a concurrent second device —
-- the "revisit with a DB function when auth arrives" IOU, called in by
-- the Lenses/Orgs pre-work (docs/lenses-orgs-feasibility.md, adopt-now
-- #1): multi-device and reconciler-adjacent traffic make the race real.
--
-- ON CONFLICT arbiters on the holdings_merge_key unique index (NULLS
-- NOT DISTINCT — a valid arbiter since PG15), so the sum happens in
-- numeric, server-side: no float drift, no lost update. security
-- invoker — RLS and the audit trigger apply exactly as for direct
-- table writes; log_holding_change fires on both arms.

create or replace function upsert_holding(
  p_material_uuid uuid,
  p_item_uuid uuid,
  p_location_uuid uuid,
  p_quality smallint,
  p_quantity numeric,
  p_unit text,
  p_recorded_build text
) returns bigint
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  v_id bigint;
begin
  if v_user is null then
    raise exception 'upsert_holding: not signed in';
  end if;
  if p_quantity <= 0 then
    raise exception 'upsert_holding: non-positive quantity';
  end if;

  insert into holdings
    (user_id, material_uuid, item_uuid, location_uuid, quality,
     quantity, unit, recorded_build)
  values
    (v_user, p_material_uuid, p_item_uuid, p_location_uuid, p_quality,
     p_quantity, p_unit, p_recorded_build)
  on conflict (user_id, material_uuid, item_uuid, location_uuid, quality)
  do update set quantity = holdings.quantity + excluded.quantity,
                updated_at = now()
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function upsert_holding(uuid, uuid, uuid, smallint, numeric, text, text) from public;
grant execute on function upsert_holding(uuid, uuid, uuid, smallint, numeric, text, text) to authenticated;
