-- 00106 (057): the curated place codes cover every refinery.
--
-- The 'verse has 20 refineries (UEX's list and the scmdb mirror's
-- agree). Eleven were tied by 00104/00105; these are the other nine,
-- plus one Pyro station seen on the way.
--
-- Gateways follow RR_JP_<system it is in><system it leads to>:
-- RR_JP_PyroStanton and RR_JP_StantonPyro were confirmed in game
-- (2026-12-12), RR_JP_NyxPyro and RR_JP_PyroNyx are in the owner's
-- logs; the last three codes are the pattern applied and unseen — a
-- wrong code never matches anything. The catalog's gateway slugs come
-- from the wiki and held through five builds.
-- Pyro: each code's session log names the station once
-- (RR_P2_L4 Checkmate, RR_P3_LEO Orbituary, RR_P5_L2 Gaslight).
insert into game_place_codes (code, name, location_slug) values
  ('RR_JP_StantonPyro', 'Pyro Gateway (Stanton)', 'pyro-gateway'),
  ('RR_JP_PyroStanton', 'Stanton Gateway (Pyro)', 'stanton-gateway-2'),
  ('RR_JP_NyxPyro', 'Pyro Gateway (Nyx)', 'pyro-gateway-2'),
  ('RR_JP_PyroNyx', 'Nyx Gateway (Pyro)', 'nyx-gateway'),
  ('RR_JP_StantonNyx', 'Nyx Gateway (Stanton)', 'nyx-gateway-2'),
  ('RR_JP_NyxStanton', 'Stanton Gateway (Nyx)', 'stanton-gateway'),
  ('RR_JP_StantonTerra', 'Terra Gateway (Stanton)', 'terra-gateway'),
  ('RR_P2_L4', 'Checkmate', 'checkmate'),
  ('RR_P3_LEO', 'Orbituary', 'orbituary'),
  ('RR_P5_L2', 'Gaslight', 'gaslight')
on conflict (code) do update
  set name = excluded.name, location_slug = excluded.location_slug;

-- a code the curated list now ties needs no sightings
delete from logbook_place_sightings s
using game_place_codes c
where c.code = s.code and c.location_slug is not null;
