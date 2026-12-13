"""Which Bosun location a game place code means (feature 057).

The game's log names places by its own codes (`RR_HUR_LEO`). Two
sources tie a code to a location, kept apart on purpose:

- the **curated** list (`game_place_codes`, migration-only, one
  location per code) — the confirmed truth, the same for everyone;
- the player's own **sightings** (`logbook_place_sightings`): "while
  the log said <code>, I confirmed a capture at <location>", with a hit
  count. They suggest a location for a code the curated list does not
  tie yet, most hits first.

A capture takes the logbook's location when one of the two names it;
the screen read stays as the fallback and as the cross-check.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import httpx

from bosun.extract.models import Field, FieldStatus

SOURCE = "logbook"  # Field.source / BoxScreen.location_source of a location taken from here


@dataclass
class Places:
    curated: dict[str, str] = field(default_factory=dict)  # code -> location uuid
    seen: dict[str, dict[str, int]] = field(default_factory=dict)  # code -> {uuid: hits}

    def resolve(self, code: str | None) -> str | None:
        """The location uuid for a code, or None. Curated first; else
        the player's own sighting with the most hits (a tie is no
        answer: two places seen equally often says nothing)."""
        if not code or code.startswith("#"):
            return None
        if code in self.curated:
            return self.curated[code]
        ranked = sorted(self.seen.get(code, {}).items(), key=lambda kv: -kv[1])
        if not ranked or (len(ranked) > 1 and ranked[0][1] == ranked[1][1]):
            return None
        return ranked[0][0]

    def wants_sighting(self, code: str | None) -> bool:
        return bool(code) and not code.startswith("#") and code not in self.curated

    def count(self, code: str, location_uuid: str) -> None:
        hits = self.seen.setdefault(code, {})
        hits[location_uuid] = hits.get(location_uuid, 0) + 1

    def to_dict(self) -> dict:
        return {"curated": self.curated, "seen": self.seen}

    @classmethod
    def from_dict(cls, d: dict | None) -> Places:
        d = d or {}
        return cls(curated=dict(d.get("curated") or {}),
                   seen={c: {u: int(n) for u, n in (v or {}).items()}
                         for c, v in (d.get("seen") or {}).items()})


def fetch(client: httpx.Client) -> Places:
    """Both lists, as the signed-in player. Raises httpx.HTTPError."""

    def rows(path: str, params: dict) -> list[dict]:
        r = client.get(path, params={**params, "limit": "1000"})
        r.raise_for_status()
        return r.json()

    versions = rows("/game_versions", {"select": "id", "status": "eq.complete",
                                       "order": "id.desc", "limit": "1"})
    curated: dict[str, str] = {}
    if versions:
        slugs = {r["slug"]: r["uuid"] for r in rows("/locations", {
            "select": "uuid,slug", "game_version_id": f"eq.{versions[0]['id']}",
            "has_storage": "eq.true", "slug": "not.is.null", "order": "uuid"})}
        for r in rows("/game_place_codes", {"select": "code,location_slug",
                                            "location_slug": "not.is.null", "order": "code"}):
            if r["location_slug"] in slugs:
                curated[r["code"]] = slugs[r["location_slug"]]
    seen: dict[str, dict[str, int]] = {}
    for r in rows("/logbook_place_sightings", {"select": "code,location_uuid,hits",
                                               "order": "code,location_uuid"}):
        seen.setdefault(r["code"], {})[r["location_uuid"]] = r["hits"]
    return Places(curated=curated, seen=seen)


def report(client: httpx.Client, code: str, location_uuid: str) -> None:
    r = client.post("/rpc/logbook_place_seen",
                    json={"p_code": code, "p_location": location_uuid})
    r.raise_for_status()


# ---- applying it to a capture ---------------------------------------------


def _name_of(uuid: str, stations: dict[str, str]) -> str | None:
    return next((n for n, u in stations.items() if u == uuid), None)


def located(read: Field | None, uuid: str | None, stations: dict[str, str]) -> Field | None:
    """The location field of a capture, given what the screen read
    (`read`, may be None or unresolved) and the logbook's location
    (`uuid`, may be None). The logbook wins; a screen that resolved to
    ANOTHER place is kept as `alt` so the dialog can say so. Returns
    None when the logbook has nothing to say — the caller keeps `read`."""
    if not uuid:
        return None
    name = _name_of(uuid, stations)
    if name is None:  # a place the vocabulary does not list: cannot be pushed
        return None
    out = Field(uuid, name, 1.0, FieldStatus.OK, SOURCE)
    if read is not None and read.value and read.value != uuid:
        out.alt = (_name_of(read.value, stations) or read.raw, "screen")
    return out


def note(f: Field | None) -> str:
    """What the confirm dialog says beside a location from the logbook."""
    if f is None or f.source != SOURCE:
        return ""
    if f.alt is not None:
        return f"from the logbook — ⚠ the screen reads {f.alt[0]}"
    return "from the logbook"
