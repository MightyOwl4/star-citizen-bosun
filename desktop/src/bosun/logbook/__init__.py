"""The logbook (feature 056): what the game itself reports about the
player — read from Game.log and the local telemetry stream with the
player's consent, kept on this machine, and sent to the player's own
Bosun account as a closed list of events.

Nothing in this package opens a file or a socket unless
:func:`bosun.logbook.consent.may_read` says so.
"""

from __future__ import annotations

# The closed list. `GROUPS` are the two switches in Settings; a kind in
# a switched-off group is dropped when it is read, never stored.
LOCATION_BALANCE = "location_balance"
INVENTORY_PURCHASES = "inventory_purchases"

GROUPS: dict[str, tuple[str, ...]] = {
    LOCATION_BALANCE: (
        "location", "balance", "ship_boarded", "ship_left", "ship_called", "ship_stored",
        "session",
    ),
    INVENTORY_PURCHASES: (
        "item_moved", "cargo_left", "purchase", "sale", "commodity_trade",
        "ore_sale", "transfer", "commodity_listing",
    ),
}
KINDS: frozenset[str] = frozenset(k for kinds in GROUPS.values() for k in kinds)

# Bumped when the closed list grows: a player who agreed to a shorter
# list is asked again.
CONSENT_VERSION = 2
