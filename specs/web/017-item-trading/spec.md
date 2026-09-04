# Feature 017 — Item trading (buy & sell crafted and looted items)

**Scope:** web · **Status:** SUPERSEDED by 033-trade-round (2026-09-03:
one kind-aware dialog instead of a separate tab; crafted-quality buy
entry parked — item buys land at the q500 loot/shop convention) ·
**Created:** 2026-08-12

## Why

Crafted items are the endgame of the whole pipeline (mine → refine →
craft), and the payoff is often a *sale* — player-to-player via
Discord or UEX marketplace. Looted and shop items get flipped the same
way. Today the Trade section handles this only halfway: the schema has
always allowed item lines (`trade_lines.item_uuid`, `unit='count'`)
and the sell flow can technically draw item holdings from stock, but
the buy flow is material-only and there is no item-first UX anywhere.
Item deals end up untracked or shoehorned in.

## Ubiquitous language

- **Item deal** — a buy or sell whose lines are item-kind (crafted,
  looted, or shop items), priced per piece.
- Everything else reuses the 008 vocabulary: **facility** (commodity
  kiosk / UEX / Discord), **peer**, **trade log**, **rollback**.

## Functional requirements

- **A dedicated tab in the Trade section** for item deals, beside the
  existing market/log views — the commodity flow stays untouched.
- **Sell**: pick from item holdings (stash stock at a location),
  partial counts allowed, price per piece; the holding decrements or
  disappears; the deal lands in the trade log. Reserved stock rules
  follow the WTS composer's spirit: what the wishlist has spoken for
  is flagged. Quality/grade shown on the pick — it's what the buyer is
  paying for.
- **Buy**: item-first picker over the catalog (crafted items carry a
  quality 0–1000; shop items a grade); the purchase creates the
  holding at the chosen location (the game's "goods land where they
  change hands" rule, same as commodity buys) plus the trade record.
  A bought crafted item has unknown composition — quality is the only
  stat recorded.
- **Trade log integration**: item deals render like any trade (they
  already would — lines support items); they participate in patch
  demarcation, subtotals, and the location filter from 016.
- **Patch stamping**: item deals stamp the current patch (016's user
  setting) like every trade.
- Facilities and peer handles reuse the existing vocabulary; Discord
  is expected to dominate item deals.

## Relationship to 016

Independent to build, but both touch the trade log; 016's demarcation
and location filter should land first so this feature inherits them.

## Non-goals

- No price feed for crafted items (no market data source exists for
  player-crafted goods; prices are always user-entered — UEX terminal
  prices may prefill for shop-item lookalikes if trivially available,
  else skip).
- No escrow/negotiation tracking; Bosun records the concluded deal.
- No changes to the commodity trade flow.
