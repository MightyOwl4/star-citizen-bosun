# 044 — Boxes on a shared lens page

*Origin: UEX storefront study (`docs/uex-storefront-feasibility.md`,
2026-11-17). The UEX API cannot update a listing, so the plan is one
Bosun share link in the ad and Bosun keeping the page behind it true —
including the boxes a buyer will actually collect.*

## What

A **personal** lens share link may carry its exposed **boxes** (042)
along with the quantities. On the public page a visitor clicks any
held cell (or the Total) and sees, per exact quality, the boxes the
lens releases — biggest first, in the WTS wording ("2 SCU - 1 pcs") —
with a Copy button. The box list is the lens's *exposed* boxes (043:
whole boxes move; locked and kept boxes stay home), never the whole
holding.

## Decisions (user, 2026-11-17)

- **Explicit opt-in per link**: a "boxes" switch in the share link
  dialog, default off. Off: the payload has no boxes and the page
  behaves as today. On: box rows ride the payload and the page shows
  the note *"click on any cell for box availability"*.
- **Personal links only.** Org lens links never carry boxes (the
  org page has no switch; org payloads are built without boxes).
- **On click, not inline.** The grid stays as it is; the dialog is
  the 043 claims dialog's shape, reduced to what a visitor needs.
- Boxes may be missing for a holding (the owner never scanned them or
  the description is stale): the dialog says so for that line and
  shows the quantity alone. The note still shows when the switch is
  on — it describes the link, not the stock.

## Not in scope

Org links; a per-location breakdown (the public page is location-less
by design, 021); box images; any UEX API call.
