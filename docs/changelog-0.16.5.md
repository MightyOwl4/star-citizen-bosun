# Bosun 0.16.5 — Follow-through

*2026-11-21*

## Boxes

- The claims dialog follows a scan that lands while it is open. It
  used to keep the held number it opened with and compare it against
  the fresh boxes, flashing "stale" until closed and reopened; the row
  is now read live, like the edit dialog already did.

## Shared lenses

- A cell has a permalink. On a link that shares boxes, the open cell
  rides the address bar (`?mat=…&t=4`; no `t` for the Total column):
  copy it from the bar or with the new Link button beside Copy, and
  whoever opens it lands with that material's availability and boxes
  already up. Your own filters never hide a cell a link points at.

## Stock on UEX

- A lost relay call is retried. When the wanted number had been
  written but the call to the relay got no answer (a dropped request,
  a page left mid-flight), the feed sat at "wants N · UEX has M" for
  good because the number no longer drifted; such a feed is now poked
  again on the next pass, a reload included. A number UEX refused
  still waits for you.
