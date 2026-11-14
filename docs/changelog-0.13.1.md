# Bosun 0.13.1 — Ghosts

*2026-11-14* · desktop companion **0.3.1**

## Box scan: delete what the kiosk no longer shows

- The review dialog lists the pairs the ledger holds at the location
  that the scan did not see, each with a tick, under *Delete
  inventory not in the scan* (on by default). Confirm deletes the
  ticked pairs in the same transaction as the scan. A quality of a
  material the scan saw starts ticked — a ghost, a box moved on; a
  material the scan never met starts unticked, because a kiosk
  filtered to one ore hides the others and a scan must never wipe
  what it could not see.
- Scan reads: the grid counted over several frames so a chip hidden
  under a tooltip or misread in one frame cannot skew it, a partial
  box never counted as a stack, a few more OCR lookalikes forgiven.
- Fixing a box's material or quality in the review regroups the pairs
  on the spot, so the Before and Δ columns stay true to what will be
  pushed.

