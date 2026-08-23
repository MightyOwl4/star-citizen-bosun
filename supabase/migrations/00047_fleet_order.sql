-- Fleet ordering (027c): the user's own order for the fleet grid, and
-- the ground for hangar-bay GROUPS (whale fleets run 60-100+ hulls —
-- the flat order is the degenerate single-group case, so the followup
-- adds UI, not schema).
alter table fleet
  add column position integer,
  add column group_label text not null default '';
