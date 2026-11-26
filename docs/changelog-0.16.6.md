# Bosun 0.16.6 — After the equip

*2026-11-26*

## Fleet

- A crafted part shows its true stats the moment it is equipped.
  Moving a unit from the Stash onto a ship gives it a new ledger row,
  and the per-slot qualities that follow it were not re-read with it,
  so the ship page priced every slot at the flat average quality (a
  q934 Helix II read +34% instead of +37.2%) until something else
  refreshed the page. The same stale read wrote a false
  "crafted-without-mix" report for every such equip and unequip.
