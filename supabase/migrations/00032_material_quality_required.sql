-- Hardening (user call 2026-07-22): unknown-quality MATERIAL stock is
-- never recorded. It poisons every downstream computation (tier
-- tables, craft consumption, wishlist allocation) and the UI has no
-- honest way to render it. The web entry points now require a quality;
-- these constraints are the backstop. Items keep nullable quality —
-- unknown-provenance loot counts as the q500 default by design (012).
-- Verified zero violating rows on prime and sandbox before adding.

alter table holdings add constraint holdings_material_quality_required
  check (material_uuid is null or quality is not null);

alter table transit_cargo add constraint transit_cargo_material_quality_required
  check (material_uuid is null or quality is not null);
