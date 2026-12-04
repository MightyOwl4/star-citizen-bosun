# 047 — Bundle price: one total for the whole deal

**Status**: implemented 2026-12-04 (dev, 0.17.1; migration 00092 live on dev + prod) · **Scope**: web + one
migration · builds on 008 (Trade dialog), 016 (trade log balances),
043 (record_sell by box).

## What & why

A peer trade (UEX, Discord) is often struck as **one price for a
set**: a full armour kit "for 9–10M", a bundle thrown in to close an
upsell, "some iron for a laser" gifted along 1 SCU of copper. The
Sell dialog records a price **per line**, and a picked line with no
price is invalid, so the seller has to invent a split to get past
validation — or type the whole sum on one line and zeros on the rest
(user, 2026-12-03, selling four Defiance Tactical pieces as a set).

The deal has one number. Bosun should take that number — and record
**no price at all** for the pieces, because any split is fiction:
1 SCU copper q958 plus 0.257 SCU iron q874 for 40M has no sensible
pro-rata, and a zero on the iron is a false data point in the log
(user, 2026-12-04).

## Decisions (clarified with the user 2026-12-04)

1. **The price lives on a bundle line, not on the goods.** A bundled
   trade carries one extra line with no subject — the *bundle* — that
   holds the deal total. Goods lines in a bundle carry **no money**:
   unit price and the line's aUEC total (`amount`) are both null,
   "undefined", never a share. Their **quantity stays exact** — it is
   what the stock shrink, the boxes handed over and a later rollback
   go by; nothing about inventory changes. The log stays consistent
   (lines still sum to the deal) and history stays honest (no invented
   per-piece prices). User's proposal, adopted.
2. **A line may still be priced inside a bundle.** When the seller
   knows what one piece fetched (the copper at 40M, the iron thrown
   in), that line keeps its own price and the bundle total covers the
   rest — which may be zero when the rest was a gift.
3. **Kiosk sells stay per-SCU**, no bundle: the kiosk pays one
   commodity at a time. Bundle is a UEX / Discord affair. (Confirmed
   by the user.)
4. **Sell only for now.** A bundled buy has the same shape and can
   follow in the same model; not in this round.

## Behaviour

1. **Sell tab, UEX or Discord: a `bundle` switch.** On, the footer
   gains one field, "bundle total aUEC", and the per-line price
   column turns optional (placeholder "in bundle"). A picked line
   needs only a quantity. The deal total shown is bundle + priced
   lines. The button reads "Sell N lines · bundle". Off (default):
   today's behaviour, every picked line needs a price.
2. **Validity (bundle on):** every picked line has a valid quantity;
   the bundle total parses (0 allowed) whenever at least one picked
   line is unpriced; a priced line parses. The bundle total is
   ignored when every line is priced.
3. **The record.** One trade; goods lines as today (exact quantity,
   unit, boxes) but with null unit price and null aUEC total where
   unpriced; plus one bundle line (no subject, quantity 1,
   unit count, unit_price = amount = the bundle total). No bundle
   line is written when nothing was unpriced.
4. **The log.** A bundled trade shows a `bundle` chip carrying the
   bundle amount among its lines; unpriced goods lines show "in
   bundle" where the "@ unit · amount" would be. The trade total and
   the 016 balances count bundle + priced lines, so they equal the
   deal. The resource filter keeps a trade's bundle line whenever one
   of its goods lines matches, so "how did I do on copper" still sees
   the money the copper deal brought.
5. **Delete with rollback** returns the goods lines' stock and skips
   the bundle line (nothing to return).
6. **Nothing feeds the market.** Own trades never fed the 024
   estimates; an unpriced line is no estimate either.

## Out of scope

- Kiosk bundles; bundled buys (Decision 4); editing a recorded split.
- Any pro-rata or "share" display — rejected by design.
