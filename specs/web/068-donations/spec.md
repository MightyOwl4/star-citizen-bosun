# 068 — Donations in the trade log

Status: clarified 2026-12-22 — ready to plan.

## Why

A gift is not a sale. Today the owner logs a gift of materials as a
sale at 0 aUEC, and a gift of money cannot be logged at all: when the
logbook sees money sent to another player, the suggestion can only be
recorded as a purchase or dismissed as "Not a trade" — and a dismissal
keeps nothing. So the log says "sold" for what was given away, the
figures count gifts as trades, and donated money leaves no trace.

## What

A trade has a third kind beside **sold** and **bought**: a
**donation** — something given away. (Gifts received are not in this
round.)

- **Goods.** In the trade dialog, beside Buy and Sell: Donate. Stock
  leaves, as on a sale. No price is asked and none is filled from the
  market.
- **Money.** A donation may carry money and no goods: an amount, the
  player, the time. This is the shape the logbook's transfer
  suggestions have.
- **Suggestions.** A player-transfer suggestion offers three answers:
  record it as a trade (as today), record it as a donation, or "not a
  trade" (dismiss, as today). The donation answer is offered on money
  SENT; money that came in keeps the two answers it has. A donation recorded by hand around the same
  time and amount clears the suggestion, as a hand-recorded trade does.
- **The log.** Donations are tagged "donated", have their own choice
  in the kind filter, and the handle search finds them.
- **The figures.** A donation is never a sale or a purchase:
  - it stays out of sold/bought quantities, of the earners table and
    of anything read as a price;
  - what was donated is shown as its own line beside the trade
    balance, not inside it: the money, and the goods (what and how
    much — goods given away have no price to add up).
- **Undo.** Deleting a donation puts its stock back, as deleting a
  sale does.
- **Dismissed suggestions.** A suggestion dismissed earlier can be
  restored (as today) and then recorded as a donation.

## Out of scope

- Gifts RECEIVED, goods or money (owner, 2026-12-22: giving only).
- Turning the 0 aUEC sales already in the log into donations — done
  by hand by the owner, no tool.
- Organisation pledges and hand-overs (022) — their own flow.
- Editing a past trade (008 keeps it out).
- Commodity-terminal suggestions: a terminal does not take gifts.

## Commitment

- **Data stays yours / consent per kind:** nothing new is read from
  the game or sent anywhere. A donation is the player's own entry in
  their own log; the other player's name is kept exactly as a trade's
  is, hidden by Anonymize, and stays out of what the Catalog MCP reads.
- **Everything in the open:** the export includes donations (they are
  trade rows).
- No other promise is touched.
