-- 005/009 follow-up: yield rows carry their on-terminal POSITION so
-- the web panel lists materials in the same order as the refinery
-- screen — side-by-side comparison without eye gymnastics. Stamped by
-- the desktop push (merge keeps existing positions, scrolled-in rows
-- append); legacy rows stay null and sort last by quality.

alter table refinery_order_yields add column position smallint;
