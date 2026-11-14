# Bosun 0.13.1 — Ghosts

*2026-11-14* · desktop companion **0.3.1**

## Box scan: delete what the kiosk no longer shows

- The review dialog lists the qualities of the scanned ores the
  ledger holds at the location that the scan did not see — a ghost,
  a box moved on — each ticked, under *Delete inventory not in the
  scan* (on by default). Confirm deletes the ticked pairs in the same
  transaction as the scan. Only the scanned ores qualify: a scan of
  iron says something about iron there and nothing about the rest,
  since a kiosk filtered to one ore hides the others.
- Scan reads: the grid counted over several frames so a chip hidden
  under a tooltip or misread in one frame cannot skew it, a partial
  box never counted as a stack, a few more OCR lookalikes forgiven.
- A tooltip whose border runs through the bright ore icon above it
  is found again (ten misses on one tile).
- Fixing a box's material or quality in the review regroups the pairs
  on the spot, so the Before and Δ columns stay true to what will be
  pushed.

