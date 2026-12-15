# 061 — Estimated balance before the first reading

Status: shipped in web 0.28.0 (2026-12-15)

## What & why

The Wealth monitor starts on the day the game's telemetry was first
read: the balance cannot be imported from old logs, so a player who
imports 90 days of sessions still sees a nearly empty chart. The
logbook does hold most of what moved the balance in those days —
shop purchases, commodity trades, aUEC sent and received — so the
days before the first reading are **estimated** by walking back from
it. A full chart that is roughly right beats an empty one (owner,
2026-12-15); the estimate is always marked as one.

## Rules

- The anchor is the first real balance reading. Going back from it,
  every logbook event with an amount is undone in turn: a purchase
  or a bought commodity adds its total back, a sale or received aUEC
  takes it away.
- Estimated days are candles like the real ones, on the player's day
  (060). Each carries a small dot under its day lane; the tooltip
  and the table say "estimated".
- From the first reading on, only readings count. Without any
  reading there is no anchor and nothing is estimated.
- An estimate never goes below zero; it is held at zero instead.
- What it cannot see: mission and bounty payouts, refinery fees and
  ore sold at a refinery (the log gives no amount), fines, repair,
  fuel, rentals, insurance. The error grows the further back it goes.
- The trade log is NOT a source: within the logbook's 90 days a
  trade recorded there is the same aUEC as a logbook event (a
  commodity trade, a transfer), so using both would count it twice.

## Out of scope

Estimating gaps between real readings; correcting the estimate by hand.
