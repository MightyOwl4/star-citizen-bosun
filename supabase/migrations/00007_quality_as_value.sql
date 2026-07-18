-- 002 clarification (user, 2026-07-18): holdings store the actual
-- in-game quality VALUE (0–1000), not a tier index. Rationale:
-- item-kind ingredients (gems, e.g. Feynmalime q965/q1000) are also
-- quality-quantized on the same scale but aren't covered by
-- material_quality_tiers yet; storing the value is self-describing and
-- the tier is derivable by lookup. Inventory holds only game-possible
-- quantized values — no in-game process alters quality (CIG stance:
-- no quality upgrading). Blended fabricator OUTPUT quality (weighted
-- average, e.g. q977) exists only on crafted results, never on held
-- materials.

alter table holdings drop constraint holdings_quality_check;
alter table holdings add constraint holdings_quality_check
  check (quality between 0 and 1000);
