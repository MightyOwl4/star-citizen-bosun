# Bosun 0.16.1 — The floor

*2026-11-20* · spec 045 v4 on 0.16.0

## UEX marketplace

- **Minimum listing value** (Settings → Integrations → UEX
  marketplace). A fed listing whose number times its own UEX price
  falls under it is held at **sold out**, and comes back by itself
  once the stock clears the bar — your "minimum trade 1M" disclaimer,
  enforced instead of advertising one box of Stileron. Empty = no
  floor; accepts M/k.
- Every tie can carry **its own minimum** in what its number counts
  ("Stileron 517 — minimum 15 SCU") under UEX listings…; it replaces
  the value floor for that listing. A held listing says so on its row
  and in the Trade cell mark's tooltip, with the number the stock
  would otherwise advertise.
- **UEX listings… opens from the Trade tab bar** too, while the UEX
  lens is on. Its rows now show the very number the automatic push
  sends — place split and floor included — instead of the whole line.
  The listing's price, title, place and expiry are refreshed from UEX
  on the UEX lens.

## Under the hood

- Migration 00088 adds `min_stock` and `listing_price` to
  `uex_feeds`; the RLS audit covers both. The floor is judged in the
  browser from the stored price, so no extra UEX call per push.
