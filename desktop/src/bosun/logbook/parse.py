"""Game.log → logbook events: an ALLOW-LIST.

A line is looked at only as far as its tag (`<…>` after the level).
A tag that is not in :data:`_HANDLERS` ends it there: the rest of the
line is never matched, split or kept. The log is full of other
players — their handles, gear and movements — and none of it is on
the list.

Two named exceptions read a handle that is not the local player's
(spec 056): the counterparty of an aUEC transfer, and the owner of a
ship the player boards. The local player's own handle is learned from
the login line, used to tell "mine" from "not mine", and never put
into an event.

Pure: no I/O, no clock. Feed lines in order, collect events.
"""

from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta

# how long a commodity trade / ore sale waits for an error line
# before it counts as done (a success writes nothing)
SETTLE_S = 5.0
# how long a purchase waits for the game to re-query a worn container:
# it does so within milliseconds when the goods went to a backpack or
# armour piece, and writes nothing when they went to the local inventory
DESTINATION_S = 1.0
# stacks put into a box at the freight kiosk count towards the pull
# that follows within this long (a box is filled, then sent up)
LOADED_S = 600.0


@dataclass(frozen=True)
class Event:
    at: str  # the log's own ISO-8601 UTC stamp
    kind: str
    payload: dict = field(default_factory=dict)

    @property
    def key(self) -> str:
        """Stable for the same event read twice (live, then imported)."""
        # The key is the event's identity, not its wording: it is built
        # from the fields the first release sent, so a later build that
        # reads the same line (and adds `to`, or calls the shop figure
        # `total`) does not store the event a second time.
        ident = {k: v for k, v in self.payload.items() if k not in ("to", "stacks_loaded")}
        if self.kind in ("purchase", "sale") and "total" in ident:
            ident["price"] = ident.pop("total")
        body = json.dumps(ident, sort_keys=True, separators=(",", ":"))
        # an ore sale was first sent as `refinery_order`: the same key
        kind = "refinery_order" if self.kind == "ore_sale" else self.kind
        return hashlib.sha1(f"{self.at}|{kind}|{body}".encode()).hexdigest()[:40]


_HEAD = re.compile(r"^<(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z)> \[\w+\] <([^>]+)> ?")
# the one line read without a tag: the log's own opening line (060)
_STARTED = re.compile(r"^<(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z)> Log started on ")
STARTED_NEEDLE = b"> Log started on "
# Which universe the log is of. The game names it near the top
# (`[Trace] Environment:   PUB`): PUB is the live universe, PTU a test
# one. The channel FOLDER does not say — the launcher copies folders,
# logs included (a PTU folder full of live sessions is the norm).
_ENVIRONMENT = re.compile(r"^<[^>]+> \[\w+\] Environment:\s+(\S+)")
ENVIRONMENT_NEEDLE = b"] Environment:"
LIVE_ENVIRONMENT = "PUB"
_CONT = re.compile(r"^<\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z> ([\d,]+) aUEC\s*$")

_LOGIN = re.compile(r"User Login Success - Handle\[([^\]]+)\]")
# 5.0 dropped that line. The name is now in the character list the login
# service sends (the current character's line) and in the hub sign-in's
# answer; either is enough, and only the name is taken from them.
_CHARACTER = re.compile(r"^Character: .* - name (\S+) - state STATE_CURRENT\b")
_HUB_AUTH = re.compile(r"^\[HubAuth\] Authentication \{success\} : name\[([^\]]+)\]")
_LOCATION = re.compile(
    r"^Player \[([^\]]+)\] is changing location\. Landing \[(\d+)\] -> \[(\d+)\]\.")
_REQ_INVENTORY = re.compile(
    r"^Player\[([^\]]+)\] requested inventory for Location\[([A-Za-z0-9_\-]+)\]")
_UNSTOW = re.compile(r"Processed bindings into transfer request - Entities: (\d+), Location: (\d+)")
_STACK_MOVED = re.compile(r"MoveItemStack Success - Moved from: \d+:Location:(\d+)")
_SHOP = re.compile(
    r"shopName\[([^\]]*)\] kioskId\[\d+\] client_price\[([\d.]+)\] "
    r"itemClassGUID\[([0-9a-f\-]{36})\] itemName\[([^\]]*)\] quantity\[(\d+)\]")
_SHOP_RESPONSE = re.compile(r"result\[(\w+)\] type\[(\w+)\]")
_COMMODITY_SELL = re.compile(
    r"shopName\[([^\]]*)\] kioskId\[\d+\] amount\[([\d.]+)\] resourceGUID\[([0-9a-f\-]{36})\] "
    r"autoLoading\[\d\] quantity\[([\d.]+)\]")
_COMMODITY_BUY = re.compile(
    r"shopName\[([^\]]*)\] kioskId\[\d+\] price\[([\d.]+)\] shopPricePerCentiSCU\[([\d.]+)\] "
    r"resourceGUID\[([0-9a-f\-]{36})\] autoLoading\[\d\] quantity\[([\d.]+) cSCU\]")
_BOX = re.compile(r"boxSize\[([\d.]+)\] \| unitAmount\[(\d+)\]")
_SHOP_NAME = re.compile(r"shopName\[([^\]]*)\]")
_MOVE = re.compile(
    r"Type\[(\w+)\] for '([^']+)' \[\d+\] "
    r"Source Inventory\[([^\]]*)\] Target Inventory\[([^\]]*)\]\. "
    r"Source\[([^\]]*)\] amount\[(\d+)\].*? action\[(\w*)\]")
_CALLED = re.compile(r"VehicleEntityId: \[(\d+)\], LandingArea: (\S+?)'s")
_STOWED = re.compile(r"Attempting to stow current vehicle \[(\d+)\]")
_NOTE = re.compile(r'^Added notification "(.*)$')
_JOINED = re.compile(r"^You have joined channel '(.+) : ([^' :]+)'\.")
_LEFT = re.compile(r"^You have left the channel '(.+) : ([^' :]+)'\.")
_RECEIVED = re.compile(r"^(\S+) has sent you:\s*$")
_SENT = re.compile(r"^You sent (\S+):\s*$")

_MOVE_TYPES = frozenset({"Move", "Store", "Stack", "Split", "Interaction"})


def _stamp(at: str) -> datetime:
    return datetime.strptime(at, "%Y-%m-%dT%H:%M:%S.%fZ")


def _inventory(ref: str) -> dict:
    """`<owner>:Location:<n>` → where it is, without the entity ids."""
    parts = ref.split(":")
    if len(parts) == 3 and parts[1] == "Location" and parts[2].isdigit():
        return {"kind": "location", "number": int(parts[2])}
    if len(parts) == 3:
        return {"kind": parts[1].lower()}
    return {"kind": "none"}


class LogParser:
    """One per log file (a session). `codes` maps the game's location
    numbers to its location codes; pairs learned on the way are added
    to it and reported through `learned`."""

    def __init__(self, codes: dict[int, str] | None = None) -> None:
        self.codes: dict[int, str] = dict(codes or {})
        self.learned: dict[int, str] = {}
        self.handle: str | None = None
        self._landing: int | None = None  # where the player is; 0 = nowhere
        self._called: set[str] = set()  # vehicle ids this player called; never sent
        self._pending_shop: dict[str, Event] = {}  # 'Buying' | 'Selling' → the request
        self._settling: list[Event] = []  # commodity trades / ore sales in their window
        self._bought: tuple[Event, str] | None = None  # a purchase and when the shop said yes
        self._loaded: list[tuple[str, int]] = []  # (at, location) of stacks put into a box
        self._transfer: tuple[str, str, str] | None = None  # at, direction, counterparty
        self._last_listing: tuple | None = None
        self._listing: Event | None = None
        # 060: the session this log is. `last_at` is the stamp of the last
        # line the file held — set by whoever feeds the lines, from the
        # stamp alone; the line itself is not read.
        self._session_open = False
        self.last_at: str | None = None
        # 062: between entering the universe and leaving it
        self._in_universe = False
        # which universe this log is of; None until the log says (a log
        # that never says is taken as the live one)
        self.environment: str | None = None
        # The log opens ("Log started on", line 2) BEFORE it names its
        # universe (line 11 in every one of 757 real logs, 2026-12-19):
        # until the universe is known nothing is given out — what was
        # read waits in `_held` and is then told, or dropped. A log
        # that reaches its first listed line (hundreds of lines on)
        # or its end without saying is the live one.
        self._undecided = True
        self._held: list[Event] = []
        self._listed = False  # a listed line was read: the header is behind us

    @property
    def live(self) -> bool:
        """Bosun keeps the live universe only: a test universe has its
        own balance, its own stock and its own wipes, and none of it is
        the player's ledger. A log of any other environment yields no
        events at all."""
        return self.environment is None or self.environment == LIVE_ENVIRONMENT

    # ---- feeding ------------------------------------------------------

    def _out(self, events: list[Event], *, decide: bool = False) -> list[Event]:
        """The one way out for events: held while the universe is not
        known, dropped when it is a test one. `decide` says the wait is
        over (the log named its universe, went past its header, or
        ended)."""
        if self._undecided:
            if not decide:
                self._held.extend(events)
                return []
            self._undecided = False
            events = self._held + events
            self._held = []
        return events if self.live else []

    def feed(self, line: str) -> list[Event]:
        if self.environment is None and self._transfer is None:
            m = _ENVIRONMENT.match(line)
            if m:
                self.environment = m.group(1)
                return self._out([], decide=True)
        out = self._feed(line)
        return self._out(out, decide=self._listed)

    def _feed(self, line: str) -> list[Event]:
        if self._transfer is not None:
            # the only continuation line ever read: the amount of a transfer
            at, direction, counterparty = self._transfer
            self._transfer = None
            m = _CONT.match(line)
            if m:
                return [Event(at, "transfer", {
                    "direction": direction,
                    "amount": int(m.group(1).replace(",", "")),
                    "counterparty": counterparty,
                })]
        head = _HEAD.match(line)
        if not head:
            started = _STARTED.match(line)
            if started:
                self._session_open = True
                self._in_universe = False
                return [Event(started.group(1), "session", {"phase": "started"})]
            return []
        at, tag = head.group(1), head.group(2)
        handler = _HANDLERS.get(tag.rsplit("::", 1)[-1])
        if handler is None:
            return []  # not on the list: the line ends here
        self._listed = True
        out = self._released(at)
        out.extend(handler(self, at, line[head.end():]))
        return out

    def settle(self) -> list[Event]:
        """Nothing more is coming for now (the log went quiet, or the
        file ended): what was waiting for an error line is done."""
        out, self._settling = self._settling, []
        out.extend(self._purchase_to("local"))
        if self._listing is not None:
            out.append(self._listing)
            self._listing = None
        return self._out(out)

    def end_session(self) -> list[Event]:
        """The log is over and no quit line came (a crash, or the game
        was killed): the session ended at the log's last line."""
        if not self._session_open or self.last_at is None:
            return []
        self._session_open = False
        self._in_universe = False
        # the log is over: one that never named its universe was live
        return self._out([Event(self.last_at, "session", {"phase": "ended", "clean": False})],
                         decide=True)

    def release_due(self, at: str) -> list[Event]:
        """What has waited long enough as of `at` (the log's clock, or
        the wall clock in UTC while following a live log)."""
        return self._out(self._released(at))

    def _purchase_to(self, where: str) -> list[Event]:
        if self._bought is None:
            return []
        event, _ = self._bought
        self._bought = None
        return [Event(event.at, event.kind, {**event.payload, "to": where})]

    def _released(self, at: str) -> list[Event]:
        if not self._settling and self._listing is None and self._bought is None:
            return []
        now = _stamp(at)
        out: list[Event] = []
        if self._bought is not None and (
                now - _stamp(self._bought[1]) > timedelta(seconds=DESTINATION_S)):
            out.extend(self._purchase_to("local"))
        out += [e for e in self._settling if now - _stamp(e.at) > timedelta(seconds=SETTLE_S)]
        self._settling = [e for e in self._settling if e not in out]
        window = timedelta(seconds=SETTLE_S)
        if self._listing is not None and now - _stamp(self._listing.at) > window:
            out.append(self._listing)
            self._listing = None
        return out

    # ---- handlers (each: the rest of an allowed line → events) --------

    def _quit(self, at: str, rest: str) -> list[Event]:
        # a clean exit; a second quit line of the same shutdown adds nothing
        if not self._session_open:
            return []
        self._session_open = False
        self._in_universe = False
        return [Event(at, "session", {"phase": "ended", "clean": True})]

    def _joined(self, at: str, rest: str) -> list[Event]:
        # 062: the player enters the universe (LIVE, PTU and HOTFIX write
        # the same line). Only that it happened is kept — the server's
        # address and shard on the line are not read. A second entry
        # without a leave in between is the same stay.
        if self._in_universe:
            return []
        self._in_universe = True
        return [Event(at, "session", {"phase": "joined"})]

    def _left(self, at: str, rest: str) -> list[Event]:
        # back at the menu; the game closing in the universe writes no
        # such line, and the session's end then ends the stay
        if not self._in_universe:
            return []
        self._in_universe = False
        return [Event(at, "session", {"phase": "left"})]

    def _login(self, at: str, rest: str) -> list[Event]:
        m = _LOGIN.search(rest)
        if m:
            self.handle = m.group(1)
        return []

    def _character(self, at: str, rest: str) -> list[Event]:
        m = _CHARACTER.match(rest)
        if m:
            self.handle = m.group(1)
        return []

    def _hub_auth(self, at: str, rest: str) -> list[Event]:
        m = _HUB_AUTH.match(rest)
        if m:
            self.handle = m.group(1)
        return []

    def _code(self, number: int) -> str:
        return self.codes.get(number) or f"#{number}"

    def _location(self, at: str, rest: str) -> list[Event]:
        m = _LOCATION.match(rest)
        if not m or self.handle is None or m.group(1) != self.handle:
            return []
        # `Landing [A] -> [B]`: B is where the player is now (0 = nowhere),
        # but A is NOT where they were a line ago — the game keeps the last
        # landing area there through a whole flight ("[X] -> [0]" on every
        # line of it) and writes "[X] -> [X]" on coming back to X. So the
        # change is taken against what this parser last saw, not against A.
        line_before, after = int(m.group(2)), int(m.group(3))
        before = line_before if self._landing is None else self._landing
        self._landing = after
        if after == before:
            return []
        if after:
            payload = {"phase": "arrived", "number": after, "code": self._code(after)}
        else:
            number = before or line_before
            payload = {"phase": "left", "number": number, "code": self._code(number)}
        return [Event(at, "location", payload)]

    def _request_inventory(self, at: str, rest: str) -> list[Event]:
        m = _REQ_INVENTORY.match(rest)
        if not m or self.handle is None or m.group(1) != self.handle or not self._landing:
            return []
        if self._landing in self.codes:
            return []
        code = m.group(2)
        self.codes[self._landing] = code
        self.learned[self._landing] = code
        # the arrival went out under its number: say where it was
        return [Event(at, "location", {"phase": "arrived", "number": self._landing, "code": code,
                                       "resolved": True})]

    def _unstow(self, at: str, rest: str) -> list[Event]:
        m = _UNSTOW.search(rest)
        if not m:
            return []
        number = int(m.group(2))
        payload = {"tiles": int(m.group(1)), "number": number, "code": self._code(number)}
        # what was put into a box at this kiosk just before: a count is
        # all the game writes — never which items
        now = _stamp(at)
        stacks = sum(1 for t, n in self._loaded
                     if n == number and now - _stamp(t) <= timedelta(seconds=LOADED_S))
        self._loaded = []
        if stacks:
            payload["stacks_loaded"] = stacks
        return [Event(at, "cargo_left", payload)]

    def _stack_moved(self, at: str, rest: str) -> list[Event]:
        m = _STACK_MOVED.search(rest)
        if m:
            self._loaded.append((at, int(m.group(1))))
        return []

    def _shop_request(self, kind: str, flow: str, at: str, rest: str) -> list[Event]:
        m = _SHOP.search(rest)
        if m:
            self._pending_shop[flow] = Event(at, kind, {
                # the figure is for the whole quantity (checked against the
                # balance: 5 bottles, client_price 35, balance -35)
                "shop": m.group(1), "total": round(float(m.group(2))),
                "item_uuid": m.group(3), "item": m.group(4), "quantity": int(m.group(5)),
            })
        return []

    def _shop_buy(self, at: str, rest: str) -> list[Event]:
        return self._shop_request("purchase", "Buying", at, rest)

    def _shop_sell(self, at: str, rest: str) -> list[Event]:
        return self._shop_request("sale", "Selling", at, rest)

    def _shop_response(self, at: str, rest: str) -> list[Event]:
        m = _SHOP_RESPONSE.search(rest)
        if not m:
            return []
        pending = self._pending_shop.pop(m.group(2), None)
        if pending is None or m.group(1) != "Success":
            return []
        if pending.kind != "purchase":
            return [pending]
        out = self._purchase_to("local")  # an earlier one still waiting
        self._bought = (pending, at)
        return out

    def _commodity_sell(self, at: str, rest: str) -> list[Event]:
        m = _COMMODITY_SELL.search(rest)
        if m:
            self._settling.append(Event(at, "commodity_trade", {
                "direction": "sold", "shop": m.group(1), "total": round(float(m.group(2))),
                "material_uuid": m.group(3), "boxes_total": float(m.group(4)),
                "boxes": [{"scu": float(s), "count": int(n)} for s, n in _BOX.findall(rest)],
            }))
        return []

    def _commodity_buy(self, at: str, rest: str) -> list[Event]:
        m = _COMMODITY_BUY.search(rest)
        if m:
            self._settling.append(Event(at, "commodity_trade", {
                "direction": "bought", "shop": m.group(1), "total": round(float(m.group(2))),
                "unit_price_cscu": float(m.group(3)), "material_uuid": m.group(4),
                "scu": round(float(m.group(5)) / 100, 4),
                "boxes": [{"scu": float(s), "count": int(n)} for s, n in _BOX.findall(rest)],
            }))
        return []

    def _commodity_error(self, at: str, rest: str) -> list[Event]:
        if "Error" in rest:
            self._settling = [e for e in self._settling if e.kind != "commodity_trade"]
        return []

    def _refinery(self, at: str, rest: str) -> list[Event]:
        # The game's "refinery request" is ore SOLD at a refinery's ore
        # terminal; a work order writes no line (measured 2026-12-13).
        m = _SHOP_NAME.search(rest)
        if m:
            self._settling.append(Event(at, "ore_sale", {"shop": m.group(1)}))
        return []

    def _refinery_error(self, at: str, rest: str) -> list[Event]:
        if "Error" in rest:
            self._settling = [e for e in self._settling if e.kind != "ore_sale"]
        return []

    def _listing_line(self, at: str, rest: str) -> list[Event]:
        """A terminal lists the player's cargo one line per commodity,
        every box size of it on that line (2026-12-13: 16 × 4, 3 × 2
        and 2 × 1 SCU of one material came as one line — only the first
        size was being kept); one event per run of lines, identical
        consecutive runs once."""
        shop = _SHOP_NAME.search(rest)
        rows = [{"scu": float(s), "count": int(n)} for s, n in _BOX.findall(rest)]
        if not shop or not rows:
            return []
        if self._listing is not None and self._listing.payload["shop"] == shop.group(1):
            self._listing.payload["boxes"].extend(rows)
            return []
        out = [self._listing] if self._listing is not None else []
        self._listing = Event(at, "commodity_listing", {"shop": shop.group(1), "boxes": rows})
        return out

    def _vehicle_called(self, at: str, rest: str) -> list[Event]:
        m = _CALLED.search(rest)
        if not m or self.handle is None or m.group(2) != self.handle:
            return []
        self._called.add(m.group(1))
        return [Event(at, "ship_called", {})]

    def _vehicle_stored(self, at: str, rest: str) -> list[Event]:
        # every hangar in range writes this line, other players' too:
        # only a vehicle this player called in this session counts
        m = _STOWED.search(rest)
        if not m or m.group(1) not in self._called:
            return []
        self._called.discard(m.group(1))
        return [Event(at, "ship_stored", {})]

    def _move(self, at: str, rest: str) -> list[Event]:
        m = _MOVE.search(rest)
        if not m:
            return []
        if m.group(1) == "QueryInventory":
            # right after a purchase the game re-queries the worn
            # container the goods went into (backpack, armour piece)
            if (self._bought is not None and m.group(2) == self.handle
                    and _inventory(m.group(3))["kind"] == "container"):
                return self._purchase_to("worn")
            return []
        if m.group(1) not in _MOVE_TYPES:
            return []
        if self.handle is None or m.group(2) != self.handle or m.group(5) in ("", "NULL"):
            return []
        payload = {"type": m.group(1).lower(), "item": m.group(5), "amount": int(m.group(6)),
                   "from": _inventory(m.group(3)), "to": _inventory(m.group(4))}
        if m.group(7) and m.group(7) != "None":
            payload["action"] = m.group(7).lower()
        return [Event(at, "item_moved", payload)]

    def _notification(self, at: str, rest: str) -> list[Event]:
        m = _NOTE.match(rest)
        if not m:
            return []
        text = m.group(1)
        # the two named exceptions; every other notice ends here, unread
        for pattern, kind in ((_JOINED, "ship_boarded"), (_LEFT, "ship_left")):
            hit = pattern.match(text)
            if hit:
                payload = {"ship": hit.group(1)}
                # without the login line "mine" cannot be told from "not
                # mine": say nothing rather than risk sending the
                # player's own handle
                if self.handle is not None and hit.group(2) != self.handle:
                    payload["owner"] = hit.group(2)
                return [Event(at, kind, payload)]
        hit = _RECEIVED.match(text)
        if hit:
            self._transfer = (at, "received", hit.group(1))
            return []
        hit = _SENT.match(text)
        if hit:
            self._transfer = (at, "sent", hit.group(1))
        return []


# tag (the part after `::`, if any) → handler. THE allow-list.
_HANDLERS = {
    "Legacy login response": LogParser._login,
    "AccountLoginCharacterStatus_Character": LogParser._character,
    "CHubClient": LogParser._hub_auth,
    "Update Inventory Location": LogParser._location,
    "RequestLocationInventory": LogParser._request_inventory,
    "FillUnstowRequest": LogParser._unstow,
    "RmTokenMoveItemStackResult": LogParser._stack_moved,
    "SendShopBuyRequest": LogParser._shop_buy,
    "SendShopSellRequest": LogParser._shop_sell,
    "RmShopFlowResponse": LogParser._shop_response,
    "SendCommoditySellRequest": LogParser._commodity_sell,
    "SendCommodityBuyRequest": LogParser._commodity_buy,
    "RmToken_CommodityTransactionResponse": LogParser._commodity_error,
    "OnRefineryRequest": LogParser._refinery,
    "RmToken_RefineryTransactionResponse": LogParser._refinery_error,
    "AddPlayerCommodityItem": LogParser._listing_line,
    "SetVehicleSpawningInformations": LogParser._vehicle_called,
    "LandingArea_UnregisterFromExternalSystems_StowingVehicle": LogParser._vehicle_stored,
    "Inventory Mgmt Request Queued": LogParser._move,
    "SHUDEvent_OnNotification": LogParser._notification,
    "SystemQuit": LogParser._quit,
    "Join PU": LogParser._joined,
    "EndSession": LogParser._left,
}

# Raw-byte prefilter for the import (1.2 GB of old logs): a line that
# carries none of these never gets decoded. Same list, as bytes.
NEEDLES: tuple[bytes, ...] = tuple(f"<{t}>".encode() for t in _HANDLERS if "::" not in t) + tuple(
    f"::{t}>".encode() for t in _HANDLERS) + (STARTED_NEEDLE, ENVIRONMENT_NEEDLE)


def wanted(raw: bytes) -> bool:
    return any(n in raw for n in NEEDLES)
