# 070 — Set sales in the trade log

## What & why

Two faults in how a sale of a set is recorded:

1. **The suggested amount is lost.** A trade suggestion from the
   logbook (money a player sent) prefills the deal's amount on the
   first line. Picking a whole set, or switching "bundle" on, clears
   line prices — and the amount goes with them. The player types it
   again from memory.
2. **A set's money has no name.** A set sells as a bundle: the pieces
   carry no price, the money sits on one line that knows nothing of
   what it paid for. Top earners piles every set ever sold into one
   "Bundle prices" row.

## What changes

- **The amount follows the bundle.** When a suggestion's sale turns
  into a bundle — by the bundle button or by picking a set — the
  transferred amount becomes the bundle total (unless one was typed).
- **A sold set is recorded as that set.** When the lines of a sale
  that ride in the bundle are exactly N whole copies of one Stash set,
  the money line carries the set's name and N. The dialog says so
  before recording ("recorded as 2 × “name”").
- **Trade log:** the money chip reads the set's name and count where
  it read "bundle".
- **Top earners:** one row per set name, with the number of sets sold
  and what they earned. "Bundle prices" keeps only the mixed lots.

## Decisions taken (owner may overrule)

- The name is **copied** onto the trade when it is recorded. Renaming
  or deleting the set later does not rewrite the log; earners group by
  the name as recorded.
- **One kind of set per bundle.** Two different sets, or a set with
  extra unpriced pieces, stay a plain bundle: one total cannot be
  split between them without inventing prices (047's rule).
  Lines with a price of their own beside the set are fine.
- A whole set picked by hand, piece by piece, counts the same as one
  picked with the set button — it is what was sold that matters.
- Trades already in the log are not rewritten: nothing on record says
  which set an old bundle was.

## Out of scope

- Buying a set (the buy form works by item).
- Donations: a given-away set stays a list of pieces; the money line
  of a donation is money given, not a price.
- Sets sold out of a transit (the set picker is offered at a place).
- The Catalog MCP's history tool (it shows the line as it does today).

## Commitment

Touches "your data stays yours": one more fact of the player's own
trade is kept — the name they gave a set, on their own trade line,
visible to them only, exported with the rest of their data and
deleted with it. Nothing is read from the game, nothing is sent
anywhere new. No other promise is touched.
