# 067 — Polish after 1.0

Four small things the owner kept in mind while using 1.0 (2026-12-21).
They ride to players with the next patch release (1.0.1).

## What and why

1. **Trade log: find a player.** The log filters by resource, quality
   and time, but not by who the trade was with. A handle box narrows
   the log to trades with that player — part of the name is enough,
   case is ignored. While names are anonymized the box is off: a
   search would tell which mask hides whom.

2. **Patch roll: stowed kits come home.** The roll moves the stash to
   the home location, but a kit stowed elsewhere kept its old place
   and lost the links to its gear. A stowed kit now moves with the
   inventory, and its pieces are linked again to the gear that landed
   at home. The receipt says how many kits moved. The worn loadout is
   not a stowed kit and is left as it was.

3. **Blueprint page: do I hold this?** Browsing for craft targets
   meant going back to Materials to check stock. A quality pill of a
   slot now carries a subdued green border when stock of exactly that
   quality is held — solid when the free part covers one item, dashed
   when it is held but reserved. The tooltip gives both figures and
   how many items each covers: held, and free once the wishlist and
   the other claims are out. It speaks for that one slot only: two
   slots that want the same material do not share the count.
   Quality stays exact, never pooled.

4. **Fleet: ore pods.** A miner's pod saddles are slots like any
   other: the MOLE has eight, the Prospector four, the Golem two. A
   pod fits the hulls its game class names (the enhanced MISC pod
   goes on both the MOLE and the Prospector). On the ship page each
   saddle is a row with the utility gear. On the fleet card the
   saddles tell as ONE pill: the ring fills with how many pods are
   replaced ("3/8"), not with a quality — the craftable pods only
   exist from quality 800 up, so the count is the progress.

## Out of scope

- The pod's capacity and accepted ores on the ship page.
- The Catalog MCP's own copy of the loadout rules (`ship_ports`).
- Reference pages on the docs site: the draft is being read by the
  owner; these four are added to it before it is published.

## Commitment

- **Your data stays yours / consent per kind:** nothing new is read,
  kept or sent. The handle search runs in the browser over the
  player's own trade log; pills and pods read the player's own stock
  and the public game data.
- **The game is never touched:** none of this goes near the game.
- Migration 00122 changes what the patch roll does with the player's
  own kits, on their own click, and reports it in the receipt.
