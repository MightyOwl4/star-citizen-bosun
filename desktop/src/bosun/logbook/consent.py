"""The consent gate: one question, asked once, before anything is
read. No answer is No.
"""

from __future__ import annotations

from pathlib import Path

from bosun.logbook import CONSENT_VERSION, GROUPS, INVENTORY_PURCHASES, LOCATION_BALANCE

DECLINED = -1


def must_ask(consent: int) -> bool:
    """Never asked, or agreed to a shorter list than today's."""
    return 0 <= consent < CONSENT_VERSION


def may_read(consent: int) -> bool:
    return consent >= CONSENT_VERSION


def enabled_kinds(
    consent: int, location_balance: bool, inventory_purchases: bool,
) -> frozenset[str]:
    """The event kinds that may be read and kept, given the answer and
    the two switches. Empty = open nothing."""
    if not may_read(consent):
        return frozenset()
    kinds: set[str] = set()
    if location_balance:
        kinds.update(GROUPS[LOCATION_BALANCE])
    if inventory_purchases:
        kinds.update(GROUPS[INVENTORY_PURCHASES])
    return frozenset(kinds)


def record_answer(agreed: bool, path: Path | None = None) -> int:
    """Write the answer into config.json; returns the stored value."""
    from bosun.config import save_settings

    value = CONSENT_VERSION if agreed else DECLINED
    save_settings({("logbook", "consent"): value}, path)
    return value


# What the dialog and Settings show. Kept next to the gate so the words
# and the closed list change together.
QUESTION = (
    "Bosun can keep a logbook for you: where you are, your aUEC balance, and what "
    "moved through your inventory and the shops — read from the game's own log file "
    "and its local telemetry stream, and sent to your Bosun account."
)
SENT = (
    "location changes (arriving at and leaving stations, cities, outposts)",
    "your aUEC balance when it changes",
    "boarding and leaving a ship; calling and storing your ships",
    "items moved in or out of an inventory; cargo taken down a freight elevator",
    "purchases and sales at shops, commodity trades, ore sold at a refinery",
    "aUEC you sent or received",
    "when the game was started and closed, and when you entered and left the universe",
)
NEVER = (
    "anything about other players — two exceptions: the other side of an aUEC "
    "transfer, and the owner of a ship you board",
    "the log file or the telemetry stream themselves; only the events above",
    "what you type into a kiosk's search box; your health, position or flight data",
    "your own handle or account ids",
)
AFTER = (
    "You can switch it off, or delete what was sent, at any time in Settings. "
    "Without an answer nothing is read."
)
