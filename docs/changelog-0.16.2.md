# Bosun 0.16.2 — Priced

*2026-11-20* · spec 045 v4 fix on 0.16.1

## UEX marketplace

- The minimum listing value now actually sees the price. 0.16.1's
  listing lookup dropped UEX's `price` field in the mapper, so every
  tie stored no price and no listing was ever under the floor (the
  floor judges nothing without a price, by design). Ties pick the
  price up on the next pass of the UEX lens; a row the floor cannot
  judge yet says "no price on file".
