"""Box sync (042): what the ledger holds for the scanned pairs, the
diff the dialog shows, and the one RPC that replaces them.

Replace, never add (spec 042 §6): a sweep is a statement of what is at
a location now — for exactly the (material, quality) pairs it saw. The
server does the replacing in one transaction (`replace_scanned_boxes`)
and pins the History channel to 'scan'; this module only shapes the
payload and reads the "before" the dialog compares against.

The build stamped into `recorded_build` follows the web's rule (016):
the latest synced snapshot's build, unless the user's current-patch
preference names a newer patch (patch day: the snapshot lags).
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field

import httpx

from bosun.extract.boxes.models import BoxRead, BoxScreen
from bosun.sync.client import rest_client

Pair = tuple[str, int]  # (material uuid, quality value)
CHANNEL = "scan"
FILL_TOL = 0.0005


# ---- the scanned side ------------------------------------------------------


def scanned_pairs(screen: BoxScreen) -> dict[Pair, list[BoxRead]]:
    """Boxes grouped by resolved (material, quality); unresolved boxes
    are left out — the dialog refuses to push while any exist."""
    out: dict[Pair, list[BoxRead]] = {}
    for b in screen.boxes:
        if b.material.value is None or b.quality.value is None:
            continue
        out.setdefault((b.material.value, int(b.quality.value)), []).append(b)
    return out


def box_total(boxes: list[BoxRead]) -> float:
    """SCU over the boxes — or pieces, when the reads are pieces (a gem's
    tile `X13` is 13 gems, whatever its 0.001 SCU fill says)."""
    def n(b: BoxRead) -> int:
        if b.count.value is not None:
            return int(b.count.value)
        return 0 if b.pieces else 1  # a gem's unread count is unknown; a box is one

    return round(sum(n(b) * (1 if b.pieces else round(float(b.fill.value or 0), 3))
                     for b in boxes), 3)


def tally(boxes: Iterable[BoxRead]) -> str:
    """The scan in words for the push notification: "80 boxes",
    "80 pieces", or both when the kiosk showed both (user, 2026-11-14:
    gems are not boxes, the tray said "80 boxes" of Aphorite)."""
    n_boxes = sum(int(b.count.value or 1) for b in boxes if not b.pieces)
    n_pieces = sum(int(b.count.value or 1) for b in boxes if b.pieces)
    parts = []
    if n_boxes or not n_pieces:
        parts.append(f"{n_boxes} box{'es' if n_boxes != 1 else ''}")
    if n_pieces:
        parts.append(f"{n_pieces} piece{'s' if n_pieces != 1 else ''}")
    return ", ".join(parts)


def scan_payload(screen: BoxScreen) -> list[dict]:
    """`p_scan` for the RPC: one entry per pair, fills rounded to milli-
    SCU. Raises on a box the server would refuse — the dialog gates
    these first, this is the last net."""
    payload = []
    for (material, quality), boxes in scanned_pairs(screen).items():
        if any(b.pieces for b in boxes):
            if not all(b.pieces for b in boxes):
                raise ValueError("pieces and boxes in one pair")
            # a gem (00082): a quantity of pieces, no box rows
            count = sum(int(b.count.value) if b.count.value is not None else 1 for b in boxes)
            if count <= 0:
                raise ValueError("count must be positive")
            payload.append({"material_uuid": material, "quality": quality,
                            "quantity": count, "boxes": []})
            continue
        rows = []
        for b in boxes:
            if b.capacity.value is None:
                raise ValueError(f"{b.capacity.raw or '?'} is not a box size")
            fill = round(float(b.fill.value), 3) if b.fill.value is not None else None
            if fill is None or fill <= 0 or fill > b.capacity.value + FILL_TOL:
                raise ValueError(f"fill {b.fill.raw or '?'} does not fit a "
                                 f"{b.capacity.value} SCU box")
            count = b.count.value if b.count.value is not None else 1
            if count <= 0:
                raise ValueError("count must be positive")
            cap = float(b.capacity.value)
            rows.append({"capacity": int(cap) if cap == int(cap) else cap,
                         "fill": min(fill, b.capacity.value),
                         "count": int(count)})
        payload.append({"material_uuid": material, "quality": quality, "boxes": rows})
    return payload


# ---- the ledger side -------------------------------------------------------


@dataclass(frozen=True)
class BeforeBox:
    capacity: float
    fill: float
    count: int
    source: str


@dataclass
class Before:
    holding_id: int
    quantity: float
    boxes: list[BeforeBox] = field(default_factory=list)


def fetch_before(client: httpx.Client, user_id: str, location_uuid: str) -> dict[Pair, Before]:
    """Every material holding (and its box rows) at the location, as
    the signed-in user: the Before column for the scanned pairs and
    the list of what the scan did NOT see (`missing_rows`)."""
    resp = client.get("/holdings", params={
        "user_id": f"eq.{user_id}",
        "location_uuid": f"eq.{location_uuid}",
        "unit": "eq.scu",
        "material_uuid": "not.is.null",
        "select": "id,material_uuid,quality,quantity",
        "order": "id",
    })
    resp.raise_for_status()
    before: dict[Pair, Before] = {}
    by_id: dict[int, Pair] = {}
    for h in resp.json():
        if h.get("quality") is None:
            continue
        pair = (h["material_uuid"], int(h["quality"]))
        before[pair] = Before(int(h["id"]), float(h["quantity"]))
        by_id[int(h["id"])] = pair
    if by_id:
        rows = client.get("/holding_boxes", params={
            "holding_id": f"in.({','.join(str(i) for i in by_id)})",
            "select": "holding_id,capacity_scu,fill_scu,count,source",
            "order": "holding_id,id",
        })
        rows.raise_for_status()
        for r in rows.json():
            pair = by_id.get(int(r["holding_id"]))
            if pair is not None:
                before[pair].boxes.append(BeforeBox(
                    float(r["capacity_scu"]), float(r["fill_scu"]), int(r["count"]),
                    r.get("source", ""),
                ))
    return before


# ---- the diff --------------------------------------------------------------


@dataclass
class DiffRow:
    material: str  # uuid
    quality: int
    before: float | None  # None: no holding (or before unknown)
    scanned: float
    boxes: list[BoxRead]
    before_boxes: list[BeforeBox] = field(default_factory=list)

    @property
    def delta(self) -> float:
        return round(self.scanned - (self.before or 0.0), 3)


@dataclass
class MissingRow:
    """A quality of a SCANNED material the ledger holds at the location
    that the scan did not see: a ghost, or a box moved away. Only the
    scanned materials qualify (user, 2026-11-14): a scan of iron says
    something about iron at that location and nothing about the rest —
    a kiosk filtered to one ore hides the others."""

    material: str  # uuid
    quality: int
    quantity: float
    boxes: list[BeforeBox]


def missing_rows(before: dict[Pair, Before] | None, screen: BoxScreen) -> list[MissingRow]:
    """The location's unscanned qualities of the scanned materials,
    ledger order."""
    if not before:
        return []
    scanned = scanned_pairs(screen)
    materials = {m for m, _q in scanned}
    return [MissingRow(m, q, b.quantity, list(b.boxes))
            for (m, q), b in before.items() if m in materials and (m, q) not in scanned]


def diff(before: dict[Pair, Before] | None, screen: BoxScreen) -> list[DiffRow]:
    """One row per scanned pair, in scan order; `before` None means the
    ledger could not be asked (offline, signed out, no location) and
    every row's before is unknown."""
    rows = []
    for pair, boxes in scanned_pairs(screen).items():
        b = (before or {}).get(pair)
        rows.append(DiffRow(pair[0], pair[1], b.quantity if b else None, box_total(boxes),
                            boxes, list(b.boxes) if b else []))
    return rows


# ---- the build stamp -------------------------------------------------------


def patch_of(build: str) -> str:
    m = re.match(r"^(\d+)\.(\d+)", build.strip())
    return f"{m.group(1)}.{m.group(2)}" if m else build.strip()


def _numeric_build(s: str) -> list[int] | None:
    m = re.match(r"^\d+(\.\d+)*", s.strip())
    return [int(x) for x in m.group(0).split(".")] if m else None


def build_newer(a: str, b: str) -> bool:
    """Is `a` a strictly newer version than `b`, full precision (a point
    release counts); junk is never newer."""
    pa, pb = _numeric_build(a), _numeric_build(b)
    if pa is None or pb is None:
        return False
    n = max(len(pa), len(pb))
    pa, pb = pa + [0] * (n - len(pa)), pb + [0] * (n - len(pb))
    return pa > pb


def current_build_for(snapshot_build: str, current_patch: str) -> str:
    """The web's rule (016): the snapshot's full build when it belongs
    to the current patch and is not behind it, else the preference."""
    if not current_patch:
        return snapshot_build
    if (snapshot_build and patch_of(snapshot_build) == patch_of(current_patch)
            and not build_newer(current_patch, snapshot_build)):
        return snapshot_build
    return current_patch


def current_build(client: httpx.Client, user_id: str) -> str:
    """Latest complete snapshot build, overridden by the user's
    current-patch preference the way the web does it."""
    gv = client.get("/game_versions", params={
        "select": "build", "status": "eq.complete", "order": "id.desc", "limit": "1",
    })
    gv.raise_for_status()
    versions = gv.json()
    snapshot = versions[0]["build"] if versions else ""
    pref = ""
    try:
        us = client.get("/user_settings", params={
            "user_id": f"eq.{user_id}", "key": "eq.currentPatch", "select": "value",
        })
        if us.status_code == 200 and us.json():
            pref = str(us.json()[0].get("value") or "")
    except httpx.HTTPError:
        pref = ""
    build = current_build_for(snapshot, pref)
    if not build:
        raise ValueError("no game build known — sync the catalog first")
    return build


# ---- the write -------------------------------------------------------------


def replace_scanned(client: httpx.Client, location_uuid: str, build: str,
                    screen: BoxScreen, delete: Sequence[Pair] = ()) -> int:
    """One `replace_scanned_boxes` call; returns the pairs written.
    `delete`: pairs at the location the kiosk no longer shows, removed
    in the same transaction (00081). Nothing is sent for an empty scan."""
    payload = scan_payload(screen)
    if not payload:
        raise ValueError("nothing scanned — no resolved box to write")
    body = {
        "p_location_uuid": location_uuid,
        "p_recorded_build": build,
        "p_scan": payload,
    }
    if delete:
        body["p_delete"] = [{"material_uuid": m, "quality": q} for m, q in delete]
    resp = client.post("/rpc/replace_scanned_boxes", json=body)
    if resp.is_error:
        # PostgREST puts the function's RAISE text in the body; the
        # generic httpx line hid "needs at least one box" from the user
        # (field 2026-11-14: prod a migration behind the app)
        raise httpx.HTTPStatusError(_rpc_error(resp), request=resp.request, response=resp)
    return int(resp.json())


def _rpc_error(resp: httpx.Response) -> str:
    try:
        j = resp.json()
        message = j.get("message") if isinstance(j, dict) else None
    except ValueError:
        message = None
    return f"{resp.status_code} from replace_scanned_boxes: {message or resp.text[:160]}"


def push_boxes(screen: BoxScreen, supabase_url: str, supabase_key: str, auth_token: str,
               user_id: str, transport: httpx.BaseTransport | None = None,
               delete: Sequence[Pair] = ()) -> tuple[int, str]:
    """Build stamp + replace (+ the ticked deletions), as the signed-in
    user, on the 'scan' channel. Returns (pairs written, build stamped)."""
    if screen.location is None or screen.location.value is None:
        raise ValueError("location unresolved — pick it before pushing")
    if not auth_token or not user_id:
        from bosun.sync.client import LOGIN_HINT

        raise ValueError(LOGIN_HINT)
    with rest_client(supabase_url, supabase_key, auth_token, channel=CHANNEL,
                     transport=transport) as c:
        build = current_build(c, user_id)
        return replace_scanned(c, screen.location.value, build, screen, delete), build
