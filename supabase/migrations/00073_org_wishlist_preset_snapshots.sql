-- 00073: Org wishlist preset snapshots (022 refinement, 2026-10-24).
-- The personal wishlist's range presets come to org entries — but
-- craft_presets are personal rows (own-rows RLS), so an org entry
-- cannot LINK one across members. The curating owner's chosen preset
-- is SNAPSHOTTED into the entry instead: name + mode + per-slot
-- quality values, advisory and self-contained (editing the personal
-- preset later does not chase the org entry — the org goal is what
-- was curated). No new tables, no new policies: the columns ride
-- org_wishlist's owner-write/member-read RLS and its table-wide
-- grant from 00071.

alter table org_wishlist
  add column preset_name text
    check (preset_name is null or char_length(preset_name) between 1 and 60),
  add column preset_mode text
    check (preset_mode is null or preset_mode in ('precise', 'range')),
  -- [{ordinal, min, max|null}] — the craft_preset_values shape, inlined
  add column preset_values jsonb
    check (
      preset_values is null
      or (jsonb_typeof(preset_values) = 'array'
          and pg_column_size(preset_values) <= 4096)
    ),
  -- a snapshot is all-or-nothing: values and mode arrive together
  add constraint org_wishlist_preset_shape
    check ((preset_mode is null) = (preset_values is null));

comment on column org_wishlist.preset_values is
  'snapshot of the curating owner''s craft preset slot values: [{ordinal, min, max|null}]';
