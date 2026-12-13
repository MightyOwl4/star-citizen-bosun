# 058 — Pending actions: the logbook proposes, the player decides

Status: **specified** — the owner's answers of 2026-12-13 are folded
in (see "Decisions"). Scope: web. Builds on 056 Logbook and 008 Trade.

## Why

The logbook (056) sees a commodity trade the moment it happens: the
terminal, the material, the quantity and the money. The ledger (008
Trade, Materials) does not: the player still has to open Bosun, find
the stock and type the sale in. Skip that and Materials keeps showing
ore that was sold hours ago (2026-12-13: 72 SCU of Stileron sold at
Lorville for 10,108,800 aUEC — recorded by the logbook to the aUEC,
unknown to the ledger).

The log cannot finish the job alone. It never states the quality, a
terminal sells one commodity at one quality per deal, and the box list
on the sale line is unreliable (it follows a stale selection, and a
partly filled box is listed as a full one). So Bosun cannot write the
ledger on its own — but it can hand the player a trade form with
everything it knows already filled in.

## What

### The term

A **pending action** is a ledger change Bosun proposes from something
the logbook saw, waiting for the player to complete or dismiss it. It
is never applied on its own. The collection is **Pending actions**
(used as written in routes, components, files and query keys).

### v1: commodity trades, both directions

Every `commodity_trade` logbook event — sold or bought — raises one
pending action, unless the ledger already holds that trade (see
"Bypassed").

**A sale** proposes a Trade "sell" at a commodity terminal, prefilled:

- the place: where the logbook says the player was at that moment
  (the terminal's shop code is shown as a fallback when the place is
  not tied to a location);
- the material, from the game's own id on the sale line;
- the quantity sold (SCU) and the total paid; the unit price is the
  total divided by the quantity;
- the time of the sale (the game's own stamp), not the time of
  completing it;
- **the quality: suggested when the stock singles one out.** A
  terminal never mixes qualities in one deal, so selling 72 SCU means
  the player held at least 72 SCU of ONE quality (owner, 2026-12-13).
  Looking at the stock of that material within reach (the place, and
  transits there), in this order:
  1. only one quality is held → that one;
  2. exactly one held quality has at least the quantity sold → that
     one;
  3. otherwise nothing is filled, and the pick offers the qualities
     that could cover the sale first.
  The price is no help: a commodity terminal pays the same per SCU
  whatever the quality (Lorville pays 140,400 for Stileron at q330,
  q800 and q1000 alike — owner, 2026-12-13), which is also why good
  quality goes to the player market instead.
  A filled-in quality is marked **suggested** beside the field — it
  is an inference, the player's save confirms it — and stays editable.
  When nothing within reach could cover the sale, the same rules are
  tried over the player's whole stock of the material, and the form
  says the stock is recorded at another place.

**A purchase** proposes a Trade "buy" at a commodity terminal,
prefilled with the place, material, SCU, unit price (the log states
it) and total. The quality and the destination (a location or a
transit) are the player's to give.

### Completing one

Opening a pending action opens the existing sell or buy form with the
fields above filled and editable. Saving records the trade exactly as
a manual one would (holdings drawn or landed, trade log line, boxes
where 043 applies) and ties it to the logbook event. The pending
action then disappears.

When a sale cannot be drawn from stock as recorded (the material is
not held there, or less than was sold), the form says so plainly and
lets the player choose: record the trade without drawing stock, pick
another place it was held at, or fix Materials first. Selling from a
ship after moving the cargo aboard (the Lorville case: stock recorded
at the warehouse, sold from the Asgard) is the ordinary case, not an
error — stock at the same place counts as within reach.

### Dismissing one

"Not mine to record" — dismissed pending actions go away and stay
away; they are not raised again by a re-sent event. A dismissed one
can be found again for as long as its logbook event exists.

### Bypassed

When the player records the trade by hand, the matching pending
action is removed without being asked — at the moment of saving, and
also for trades recorded before the pending action was raised. A
manual trade matches when it has the same direction, the same
material, the same quantity, was traded within 24 hours of the event
(a manual entry is usually stamped when typed, not when sold), and
its total is **loosely** the same: within 5 % of the event's. The
72 SCU of Stileron sold for 10,108,800 matches a hand entry of "10M"
or "10.1M"; a different deal of the same size at another price does
not. One manual trade removes at most one pending action.

### Where it lives

Unobtrusive: a small count beside the logbook chip in the header,
shown only when there is something pending, opening a short list
(what, where, when, how much). Nothing pops up, nothing blocks, no
notification. The same list is reachable from the Trade section.

### What it never does

- Never changes Materials or the trade log without the player's save.
- Never shows or stores another player's handle (commodity trades
  have none).
- Never reaches outside the owner's account: pending actions follow
  the logbook's rule — not part of any lens, organisation, share link
  or AI connection.
- Deleting the logbook removes the pending actions with it; trades
  already recorded from them stay.

### Stage 2: player trades, from aUEC transfers (owner, 2026-12-13)

A deal with another player (UEX marketplace, Discord) leaves one
trace in the logbook: the money moving. Every `transfer` event raises
a pending action — **received** proposes a sell, **sent** a buy.

- **The transfer tells the story on its own.** The friend request and
  party invite that usually precede a deal are not read (decided in
  056: nothing about other players beyond the two named exceptions),
  and they would not settle it anyway. Bosun does not try to tell a
  trade from a gift: if it was not a trade, the player dismisses it
  ("Not a trade"). No minimum amount.
- **Prefilled:** the direction; the facility as **UEX**, switchable to
  Discord; the place the logbook had the player at; the deal's own
  time; the other player's in-game name; and the money — the amount
  becomes the total of the first line the player fills (several lines
  share it as they see fit, or use the bundle). What was traded is not
  in the log: the player picks it.
- **The in-game name (IGN) joins the trade log.** A trade recorded
  from a transfer keeps the other player's IGN beside the facility
  handle. On UEX the username is most often the IGN, so a handle left
  empty is filled with the IGN; on Discord it is not, so an empty
  handle stays empty and the IGN stands alone. The trade log shows
  both when they differ; "anonymize" hides both.
- **One deal, several transfers.** The game caps a single transfer
  (around 50M: the owner paid a 70M deal as 20 + 20 + 30), so
  transfers to or from the same player, in the same direction, each
  within 15 minutes of the one before, are ONE pending action with the
  amounts added up ("Received 70,000,000 aUEC from … in 3 transfers").
  Recording or dismissing it settles all of them.
- **Bypassed:** a hand-recorded UEX or Discord trade of the same
  direction, within 24 hours, whose money adds up to the transfer
  loosely (5 %), accounts for it.
- **Privacy:** the other player's name is already in the logbook by
  the player's consent (one of the two named exceptions). Recording
  the trade copies it into the player's own trade log, where it
  outlives the logbook's 90 days — said in Settings → Logbook and the
  privacy text. It stays the owner's alone.

## Known limits (accepted for v1)

- **Quality is an inference or the player's word.** A terminal's
  price says nothing about it. The rules above
  read Bosun's record of the stock, which can lag the game; a
  suggested quality is marked as such, never presented as read.
- **Partial boxes: unmeasured.** Whether the sale line's quantity is
  the real fill or the nominal box count is not known yet (the one
  live sale had full boxes). Until a sale with a partial box is seen,
  the quantity is prefilled as the log gives it and stays editable.
- **Stock on a transit is not looked at** when seeding the sell form:
  only holdings at places. The form's own "transit" source still
  works by hand.
- **90 days.** A pending action lives as long as its logbook event.
- **Not yet:** shop purchases and sales, refinery orders and
  unexplained balance changes (refuel, insurance claim) are candidates
  for later kinds of pending action.

## Decisions (owner, 2026-12-13)

1. **Where the list opens:** a count in the header beside the logbook
   chip, opening a panel; also reachable from the Trade section.
2. **How far back:** the last 14 days. Older commodity trades in the
   logbook raise nothing unless asked for.
3. **The "bypassed" match:** direction, material, quantity, within
   24 hours — and the total loosely (5 %), in the owner's words: "the
   last Stileron trade I could have logged as 10M manually, or 10.1".
