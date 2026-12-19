-- 00119: the stats a member writes into an org's pool have a form (066,
-- audit 2026-12-18 F-18).
--
-- org_contributions.stats is written by each member's client and read
-- by every other member's. 00098 bounded its size; nothing bounded its
-- shape, and one malformed row broke the Gear tab for the whole org.
-- The web app now reads stats through a parser that drops what it
-- could not have written (lib/stashLens parseSharedStats). This is the
-- same rule on the way in, so such a row is refused instead of stored:
--
--   { prime: {name, pct} | null, lines: [{name, pct}…],
--     set?: { name, pieces: [{ item_uuid, quality: number | null,
--                              stats?: <the same, without a set> }…] } }
--
-- Stricter than the reader in one way: no other keys.

create function shared_stats_ok(s jsonb, depth int default 0)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare
  v jsonb;
  piece jsonb;
begin
  if s is null or jsonb_typeof(s) <> 'object' then
    return false;
  end if;
  if exists (select 1 from jsonb_object_keys(s) k where k not in ('prime', 'lines', 'set')) then
    return false;
  end if;

  v := s -> 'prime';
  if v is not null and jsonb_typeof(v) <> 'null' and not (
       jsonb_typeof(v) = 'object'
       and jsonb_typeof(v -> 'name') is not distinct from 'string'
       and jsonb_typeof(v -> 'pct') is not distinct from 'string') then
    return false;
  end if;

  v := s -> 'lines';
  if v is not null and jsonb_typeof(v) <> 'null' then
    if jsonb_typeof(v) <> 'array' then
      return false;
    end if;
    if exists (
      select 1 from jsonb_array_elements(v) l
       where jsonb_typeof(l) <> 'object'
          or jsonb_typeof(l -> 'name') is distinct from 'string'
          or jsonb_typeof(l -> 'pct') is distinct from 'string') then
      return false;
    end if;
  end if;

  v := s -> 'set';
  if v is null or jsonb_typeof(v) = 'null' then
    return true;
  end if;
  -- a set's pieces carry stats of their own, and a piece is never a set
  if depth > 0
     or jsonb_typeof(v) <> 'object'
     or jsonb_typeof(v -> 'name') is distinct from 'string'
     or jsonb_typeof(v -> 'pieces') is distinct from 'array' then
    return false;
  end if;
  for piece in select p from jsonb_array_elements(v -> 'pieces') p loop
    if jsonb_typeof(piece) <> 'object'
       or jsonb_typeof(piece -> 'item_uuid') is distinct from 'string' then
      return false;
    end if;
    if piece -> 'quality' is not null and jsonb_typeof(piece -> 'quality') not in ('null', 'number') then
      return false;
    end if;
    if piece -> 'stats' is not null and jsonb_typeof(piece -> 'stats') <> 'null'
       and not shared_stats_ok(piece -> 'stats', depth + 1) then
      return false;
    end if;
  end loop;
  return true;
end;
$$;
-- a check constraint runs its function as the writing role: signed-in
-- members need it, nobody else does
revoke execute on function shared_stats_ok (jsonb, int) from public, anon;
grant execute on function shared_stats_ok (jsonb, int) to authenticated;

-- named to sort after org_contributions_stats_shape: constraints are
-- checked in name order, and the size rule should speak first
alter table org_contributions
  add constraint org_contributions_stats_well_formed
  check (stats is null or shared_stats_ok(stats));
