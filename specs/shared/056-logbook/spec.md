# 056 — Logbook: what the game already says, kept for the player

*Scope: shared (`desktop/` reads and sends, `supabase/` keeps, `web/`
shows). Status: **spec agreed 2026-12-13 — all six questions answered and
folded in; plan next.** Grounded in
`docs/research-telemetry.md` (sessions of 2026-12-12).*

## What

With the player's consent, the desktop app watches two things the game
itself publishes on the player's own machine — the game's log file and
its local telemetry stream — picks out a small, fixed set of events,
and sends them to the player's Bosun account. Bosun keeps them as the
player's **logbook**.

Straight away the web shows two things from it:

- **Where you are** — the last major location (a station, a city, a
  gateway), and when you got there.
- **Your balance** — the current aUEC figure.

Everything else that is sent is only stored for now: a history of
major location changes, which ship is out, and the inventory movements
the game reports, even where the report is incomplete. Later features
build on it; this one does not act on it.

## Why

- It is free for the player: no hotkey, no screenshot, no confirm
  dialog. The research showed the game writes where the player is, the
  ship they board, what they buy and when cargo leaves a station — and
  that balance is on the telemetry stream.
- It is the missing context for what Bosun already does. A scan says
  what is in a kiosk; the logbook says which station the player was
  standing in and when the stock there last moved.
- It is the groundwork for the owner's "logistics for free" idea
  (2026-12-12): a transit recognised from what the game reported,
  without the player entering it. That feature is NOT this spec.

## Decisions (owner, 2026-12-13)

- The desktop app monitors **both** the log and the telemetry stream
  and forwards **curated** events to Bosun — never the raw log.
- **Balance and current location go on the web straight away.**
- A **history of major location changes** is kept, and the current
  location and current balance are kept for later use.
- **Inventory transfers are sent and stored even where incomplete**;
  nothing is done with them yet.
- **Consent**: a one-time, explicit question on start — Bosun will
  send this information to your account, agree or no, you can always
  change it in Settings — and a setting in the desktop app to turn it
  off at any time.
- **Logbook** is the word for what Bosun keeps (accepted). It is used
  everywhere from here: routes, files, tables, the web, the app.
- **The telemetry stream: detect, show, help.** The app detects
  whether the game's stream is on, shows that state, and offers a
  helper that turns the setting on for the player.
- **Two stores, two lifetimes.** The desktop app keeps its own
  logbook on the player's machine for ever. Bosun's server keeps
  **90 days**: the harbor box prunes older records in batches about
  once a day.
- **Two switches.** One consent question at start; in Settings two
  switches — "location and balance" and "inventory movements and
  purchases".
- **Purchases are logged as events and nothing more.** Bought items
  are NOT added to Materials or the locker: Bosun cannot see
  consumables (gadgets, ammunition, food) being used up, so adding
  them without a way to deduct them would make the ledger worse.
- **What the events are for, later**: explaining a change so the
  player is not asked about it. If the balance moved and the logbook
  holds a purchase for that amount, there is nothing to ask; if it
  moved and nothing explains it, a later feature may ask "what
  happened?". A prompt for ship components — "add to inventory and
  log as a trade?" — is a possible later step. Neither is this spec.
- **Parties are NOT in this spec** (owner's idea, 2026-12-13, parked
  as a follow-up): a last-minute warning when the player is invited
  by, or joined by, someone they have traded with and flagged. The
  log names the inviter before the invitation is accepted and names
  members who join later; it does not list who is already in a party.
  Flags on trade partners do not exist yet. When it is built, the
  matching belongs on the player's machine — read the handle, compare
  with the player's own flags, warn, forget — so that party
  membership is never stored or sent.
- **Sales, commodity trades, ore sales at a refinery and aUEC transfers are
  on the list** (2026-12-13, after the old session logs showed the
  game writes them): they are what explains a balance change, and
  trade depends on the transfers.
- **Past sessions can be imported, if asked.** The game keeps a log
  per past session on the machine. After agreeing, the player is
  asked once more, separately: read those too? Yes brings the
  logbook's history in from before; No leaves it starting now. The
  same offer stays available as a button in Settings.
- **Balance: one figure, plus events.** As a property of the player,
  Bosun holds only the current balance. Each change is also an event
  in the logbook like any other, so "what changed, and when" can be
  answered from the history for as long as the history reaches.

## What is sent — the closed list

Only these, each with the time it happened. Anything not on the list
is not sent, and adding to the list is a spec change, a release note
and a fresh consent question.

| Event | What it carries | Shown now |
|---|---|---|
| Location changed | the place (the game's code for it), arrived or left | yes — current location, and the history |
| Balance changed | the new aUEC figure (the change is the difference from the event before) | yes — current balance |
| Ship boarded / left | the ship model and variant; whose ship it is when it is not the player's own | stored |
| Ship called or stored | the ship model, the hangar size, the place | stored |
| Item moved | the item, the amount, from where to where — as far as the game says | stored |
| Cargo left a station | the place, how many kinds of box, and how many stacks were put into a box at the kiosk just before (the game says no more — never which items) | stored |
| Purchase at a shop | the shop, the item, the quantity, the total, and whether it went to the local inventory or to something worn | stored |
| Sale at a shop | the shop, the item, the quantity, the total | stored |
| Commodity bought or sold | the terminal, the commodity, the SCU, the box split, the total (and unit price when buying) — no quality, the game gives none | stored |
| Refinery order placed | the refinery and the time (the game says no more) | stored |
| aUEC sent or received | the amount, the direction, and the other party's handle | stored |
| Commodity terminal listing | the box sizes and counts it listed (the game leaves the names out) | stored |

"Major location" means a place with an inventory of its own: a
station, a landing zone, a gateway. Points in open space and the
moments in between are not locations and are not kept.

## What is never sent (binding)

- **Anything about another player.** The log names players nearby and
  lists what they wear. Those lines are dropped unread: not parsed,
  not stored on the machine, not sent.
  - **Two exceptions, narrow and named** (owner, 2026-12-13). They
    are the only places another player's handle is ever read:
    1. *aUEC sent or received*: the other party's handle is kept with
       the event. It is the player's own transaction record — a trade
       cannot be logged without saying with whom. A transfer REQUEST
       that was not completed is not an event and is not kept.
    2. *Boarding someone else's ship*: the owner's handle is kept
       with the event, so a joint operation — hauling in a friend's
       ship — can be linked up afterwards. Only the player's own
       boarding and leaving; who else comes aboard is not kept.
- **The raw log or raw telemetry**, in whole or in part.
- **What the player types** — the game logs kiosk search text; it
  stays out.
- **Body and flight data** — health, hunger, speed, position in
  space, weapons, countermeasures. The stream has them; Bosun has no
  use for them.
- **The player's game handle and account ids** as data of their own.
  Events belong to the signed-in Bosun account and need nothing else
  to say whose they are.
- Nothing is sent while consent is off, and nothing recorded while it
  was off is sent later. (Importing past sessions is a separate,
  explicit yes — never implied by agreeing.)

## Consent, in plain terms

- The first time the desktop app starts with this feature, it asks
  once, before reading anything: what will be read, what will be sent
  (the list above, in the app's own words), that it goes to the
  player's own Bosun account and nowhere else, and that it can be
  turned off in Settings at any time. Two answers, **Agree** and
  **No**. No answer means no.
- Settings has the switch, the same list, and when each source last
  delivered something.
- The question at start is one decision for the whole feature. In
  Settings it is two switches: **location and balance**, and
  **inventory movements and purchases**. Agreeing turns both on; No
  leaves both off.
- Turning it off stops reading at once. What was already sent stays in
  the logbook until it ages out or the player deletes it (below);
  what the app kept on the machine stays there until the player
  clears it in the app.
- A new kind of event on the list asks again.
- **The import question** comes only after Agree, on its own screen:
  how many past sessions were found and from when, that the same
  rules and the same list apply to them, that the app's own logbook
  takes all of it while Bosun's server takes only the last 90 days.
  Yes / No; No is the default. Past sessions carry no balance (that
  comes only from the live stream).

## On the web

- **Current location and current balance** somewhere always in view
  for a signed-in player (placement is a plan matter), each with its
  age — "Lorville · 14 min ago" — so a stale figure is never mistaken
  for a live one. The balance is plainly visible (it is not real
  money) and SHORT: 11.3M, 900k, 50.4k — the exact figure on hover. With no logbook, nothing is shown: no empty frame,
  no nag.
- **Logbook** in Settings or the account area: the whole history,
  newest first, every kind in words, with a filter by kind and older
  pages on request (2026-12-13; at first only location changes were
  listed), and a plain count of what is stored, with the
  plain statement that Bosun keeps 90 days. One action deletes the
  whole logbook on the server; it is also deleted with the account.
  The current location and balance are not history and do not age
  out — they stay until replaced or deleted.
- The privacy page and the desktop app's own notice say what is kept,
  in the same words as the consent question.

## Boundaries (binding)

- **Passive and external, as everywhere in Bosun.** The app reads a
  file the game writes and listens to a stream the game offers on the
  player's own machine. It never reads game memory, never injects,
  never writes to game files, never sends input to the game.
- **The telemetry stream is the game's own, off by default.** It
  exists only if a setting on the player's machine turns it on for
  the game. Bosun does not need it to work: with the log alone there
  is location and everything else, and no balance.
  - The app shows one of three states — off, on but the game is not
    running, delivering — next to the consent switch, so "no balance"
    always has a visible reason.
  - The helper turns the setting on only after its own explicit yes,
    says exactly what it changes (a setting of the player's Windows
    account, not a file of the game), that the game must be restarted
    for it to take effect, and offers the same button to turn it back
    off. It is never done silently and never as part of the consent
    question.
- **The player's own data, to the player's own account.** Not shared
  with an organisation, not readable through a lens, not readable by
  an MCP connection — in this spec. Each of those would be its own
  decision with its own disclosure.
- **No analytics.** Bosun does not aggregate logbooks, count sessions
  or play time, or derive anything about players as a group. (The
  standing no-tracking stance.)
- **The desktop app works unchanged with this off**, and the web
  works unchanged without the desktop app.
- **Away from the network**, events are in the app's own logbook
  anyway and go when the connection is back, oldest first. Records
  already older than the server's 90 days are not sent.
- **The pruning runs on the harbor box** (052's machine), daily, in
  batches. Putting it there is a change ON the box: the commands are
  the owner's to run.
- **The log is the game's, and it changes.** A patch may rename or
  remove any line. An event that stops appearing stops being sent,
  quietly; a line that no longer reads cleanly is skipped, never
  guessed.

## What this does not do

- It does not change Materials, boxes, the wishlist or anything else
  in the ledger. A stored "cargo left Ruin Station" marks nothing as
  stale and moves nothing — yet.
- It does not put purchases into Materials or the locker, and does
  not ask the player about anything. Matching a balance change to the
  purchase that explains it is for the feature that will ask "what
  happened?" — not built here.
- It does not recognise a transit, a sale or a refinery job. The
  research found the contents of boxed cargo and everything about the
  refinery missing from the log; scans stay the source of truth for
  those.
- It does not show play time, routes on a map, or a balance chart.

## Open questions

None. Answered by the owner 2026-12-13 and folded in above: the
telemetry helper, the name, retention, balance history, two switches,
purchases as events only.
