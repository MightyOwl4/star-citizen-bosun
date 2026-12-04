# Bosun 0.17.1 — One price for the lot

*2026-12-04*

## Trade

- A UEX or Discord sell can be priced as a bundle: switch "bundle"
  on, give each line its quantity, and type what the lot settled at
  once. Lines you leave unpriced ride in the bundle — no price is
  invented for them and no split is made up; a line that settled on
  its own keeps its own figure, and a bundle total of 0 records the
  rest as thrown in. The kiosk stays per SCU.
- The ledger keeps the deal honest: a bundled sell carries its money
  on one "bundle" chip, the goods in it read "in bundle" instead of a
  price, and their quantities are exact as ever — stock shrinks by
  what left and a rollback puts that back. Totals and the per-patch
  balance count the bundle, and a resource filter keeps the bundle
  chip with the goods it covered, so "how did I do on copper" still
  sees the money.
