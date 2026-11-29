# Bosun 0.16.6 — After the equip

*2026-11-29*

## Fleet

- A crafted part shows its true stats the moment it is equipped.
  Moving a unit from the Stash onto a ship gives it a new ledger row,
  and the per-slot qualities that follow it were not re-read with it,
  so the ship page priced every slot at the flat average quality (a
  q934 Helix II read +34% instead of +37.2%) until something else
  refreshed the page. The same stale read wrote a false
  "crafted-without-mix" report for every such equip and unequip.
- The ship page and the Locker judge their data-integrity checks only
  once every refetch has landed. The moment after an equip or a wear,
  the loadout already named the unit's new row while the holdings
  still listed the old one, and that split second was reported as a
  broken link on every equip.

## Patch roll

- Worn gear rides the body through a patch the way parts ride their
  hull: with "parts aboard ships and worn gear stay put" ticked, the
  roll leaves the worn kit's units where they are. Untick it and they
  move home like everything else. The 4.10.2 roll sent a worn Defiance
  Arms to Lorville while the Locker kept pointing at it.
- A locker link follows its unit. A slot whose unit rolls home — worn
  or in a stowed kit — releases it and keeps the piece as a loose
  pick; the receipt counts the released links.

## Reporting

- A request that never found a network (a phone between cells, a tab
  put to sleep) is no longer reported as an application error.
