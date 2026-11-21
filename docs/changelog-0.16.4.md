# Bosun 0.16.4 — Ceiling

*2026-11-21*

## Wishlist

- A ranged slot never reaches above its range max. A wish ranged
  Iron 710–874 used to grab a q970 Iron first (best-first over
  everything) and lock it, with a q970 chevron outside its own
  ladder; the explicit boundary is now the ceiling. Dredging below
  the range to fulfil is unchanged.

## Boxes

- Adding stock on top of described boxes no longer wipes the
  description. A holding whose boxes add up to less than its quantity
  is *partial*: the boxes still hold — lenses expose them by box, the
  transit, trade and hand-over selectors still offer them — and the
  difference is *undescribed*, exposed by quantity. The boxes panel
  and the claims dialog say "+ M undescribed".
- Holds land on described boxes first. A lock on a partial holding
  pins real boxes before it touches the undescribed amount; if the
  undescribed part could fit a hold better, scanning it is the way.
- Only a holding whose boxes add up to MORE than its quantity is
  stale now (something left or was consumed without naming a box):
  by quantity until a rescan, as before, but the list stays visible
  with "over by M since <date>".
- The claims dialog follows a scan that lands while it is open. It
  used to keep the held number it opened with and compare it against
  the fresh boxes, flashing "stale" until closed and reopened; the row
  is now read live, like the edit dialog already did.

## Stock on UEX

- A lost relay call is retried. When the wanted number had been
  written but the call to the relay got no answer (a dropped request,
  a page left mid-flight), the feed sat at "wants N · UEX has M" for
  good because the number no longer drifted; such a feed is now poked
  again on the next pass, a reload included. A number UEX refused
  still waits for you.
