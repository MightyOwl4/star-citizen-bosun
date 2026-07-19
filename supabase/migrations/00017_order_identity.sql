-- 005 follow-up (T20, escalated by live data loss 2026-07-19): the
-- terminal RENUMBERS work orders when earlier ones are collected, so
-- (user, location, order_number) is not an identity — a capture after
-- collecting merged a new order into an old record and overwrote a
-- colliding (material, quality) yield row.
--
-- Identity is now the row id; order_number is display info captured
-- from the screen. The desktop push matches panels to existing orders
-- by content (yield-key fingerprint), not by number.
alter table refinery_orders
  drop constraint refinery_orders_user_id_location_uuid_order_number_key;
