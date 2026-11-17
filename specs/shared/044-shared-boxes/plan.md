# 044 — plan

- **DB** `00084_shared_lens_boxes.sql`: `lens_shares.with_boxes boolean
  not null default false`; `shared_lens()` returns `'with_boxes'`.
  Payload rows gain an optional `boxes: [{capacity, fill, count}]`
  (jsonb, inside the existing 64 KB cap). Applied to hosted dev + prod
  with their `_migrations` rows.
- **Payload** `rowsPayload(exposed, trace?)`: with a trace, each line
  carries the exposed boxes merged across the holdings behind it
  (same subject + quality), omitted when empty. Org call sites pass no
  trace. `LensShareSync` compares boxes field by field and builds the
  payload per the link's `with_boxes`.
- **Share dialog** (LensesPage): switch "boxes on the page". Toggling
  it on an existing link rewrites the payload the new way at once
  (live links would catch up anyway; snapshots need the write).
- **Public page**: note under the mode line when `with_boxes`;
  `TierTable` cell/Total click opens `SharedBoxesDialog` — per exact
  quality: quantity, the box glyph strip, the WTS lines, Copy.
- **Tests**: `tests/lib/lensSharePayload.test.ts` (merge, omit, org
  shape); `tests/pages/SharedLensPage.test.tsx` (note + dialog + copy;
  no note/click without the flag).
