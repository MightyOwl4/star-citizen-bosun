# 011 — plan

## Data (supabase)

`00027_preset_ranges.sql`:
- `craft_presets` + `mode text not null default 'precise'
  check (mode in ('precise','range'))`
- `craft_preset_values` + `quality_max smallint null
  check (quality_max between 0 and 1000)` — null for precise values;
  range rows keep min in the existing `quality` column. App-level
  guarantee (not constraint): `quality_max >= quality`.
No RLS changes — both tables already carry own-rows policies and sit
in the audit's AUTH_WRITE set.

## API (`web/src/lib/api/presets.ts`)

- `CraftPreset.values` becomes `Map<ordinal, {min, max: number|null}>`;
  `CraftPreset.mode: 'precise' | 'range'`.
- `useSavePreset` input gains `mode` and per-slot `{min, max}`, plus
  optional `presetId` — present = overwrite that preset in place
  (delete+reinsert values, update name/mode), absent = insert-or-
  replace-by-name as today.

## Page state (`CraftingDetailPage`)

- `qualities: Record<ordinal, number>` stays as the min/precise value;
  new `qualitiesMax: Record<ordinal, number>` used only in range mode
  (initialized = min when entering range mode; collapsing back to
  precise keeps the min).
- New `rangeMode: boolean` (the global switch, next to snap/free).
- Link state: `linkedPresetId: number | null` + dirty = current
  {mode, values} differ from the linked preset's stored ones.
- Live readouts (modifier deltas, weapon stats) in range mode
  evaluate at both bounds and render "a – b" (piecewise curves are
  monotonic in practice; good enough for stage 1).

## Components

- `DualSlider` (page-local or components/): two overlaid native range
  inputs, filled band between thumbs, snap/free aware, min-quality
  clamped. Precise mode renders the existing single slider.
- `PresetCard`: name, avg quality (or range), ingredient list with
  values/ranges, star (default), load, delete, linked/dirty badges.
- Preset column: cards + "Save as new" entry (name input appears on
  demand); Save/Save-as-new also surface next to the dirty badge.

## Layout

- `.body { display: grid; grid-template-columns: 2fr 1fr; }` wrapping
  the existing content (left) and the preset column (right); header
  above it full width with an accent treatment spanning both columns
  (bottom rule/gradient). `$compact` → single column, presets last.

## Testing

- Unit: average-quality helper (precise + range), dirty-detection
  helper — pure functions in `web/src/lib/presetQuality.ts` (new).
- Targeted vitest on touched files; migrate dev sandbox; tsc build.
