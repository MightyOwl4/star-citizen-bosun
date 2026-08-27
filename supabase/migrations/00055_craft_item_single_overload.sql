-- 00055: 00054 added p_blueprint_uuid to craft_item via create or
-- replace — which, with a changed parameter list, CREATES a second
-- overload instead of replacing the first. A caller passing the old
-- seven arguments then matches both (the eighth has a default) and
-- PostgREST refuses to choose. Drop the old shape; the 00054 body is
-- the only craft_item.

drop function if exists craft_item(uuid, smallint, uuid, text, jsonb, jsonb, bigint);
