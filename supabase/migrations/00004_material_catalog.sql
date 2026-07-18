-- Materials become the full commodity catalog (raw ores + refined forms
-- + other tradeables), with the raw→refined link from the source's
-- refined_version field. No FK: link resolves within the same version
-- when both forms exist, but the source doesn't guarantee it.

alter table materials add column refines_to_uuid uuid;
