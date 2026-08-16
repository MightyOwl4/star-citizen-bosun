"""Validation vocabulary — the domain facts that make noisy extraction
tractable: refined material names with their 8 per-tier quality
constants, and storage-capable station names.

Single source of truth is the shared Supabase catalog (fetched with the
public anon key and cached locally); tests use a recorded fixture. No
static copies that go stale each patch.
"""

from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass
from pathlib import Path

import httpx

_PAREN = re.compile(r"\s*\([^)]*\)")


def base_name(name: str) -> str:
    """"Tungsten (Metal)" -> "TUNGSTEN" (terminal shows uppercase base)."""
    return _PAREN.sub("", name).removeprefix("Raw ").strip().upper()


@dataclass(frozen=True)
class Vocab:
    """materials: UPPER base name -> refined material uuid;
    tiers: refined material uuid -> ascending tier constants;
    stations: UPPER station name -> location uuid."""

    materials: dict[str, str]
    tiers: dict[str, tuple[int, ...]]
    stations: dict[str, str]

    def to_dict(self) -> dict:
        return {
            "materials": self.materials,
            "tiers": {k: list(v) for k, v in self.tiers.items()},
            "stations": self.stations,
        }

    @classmethod
    def from_dict(cls, d: dict) -> Vocab:
        return cls(
            materials=dict(d["materials"]),
            tiers={k: tuple(v) for k, v in d["tiers"].items()},
            stations=dict(d["stations"]),
        )


def load_vocab(path: Path) -> Vocab:
    return Vocab.from_dict(json.loads(path.read_text(encoding="utf-8")))


def save_vocab(vocab: Vocab, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(vocab.to_dict(), indent=1), encoding="utf-8")


def collapse_material_names(materials: list[dict]) -> dict[str, str]:
    """UPPER base name -> the uuid a refinery terminal means by it.

    Both "Iron (Ore) (UnrefinedOres)" and "Iron (Metal)" collapse to
    IRON; the terminal shows REFINED output, so the refined form must
    win. kind=='refined' alone is not enough — the catalog miskinds
    some refined forms (Iron (Metal) arrives as raw_resource), so being
    someone's refine-TARGET is the next-best proof, and a raw form that
    refines into something else must never win over its own target.
    Seen live: IRON captures pushed the ore uuid, which holdings then
    (correctly) refused to display."""
    refine_targets = {m["refines_to_uuid"] for m in materials if m["refines_to_uuid"]}

    def rank(m: dict) -> int:
        if m["kind"] == "refined":
            return 0
        if m["uuid"] in refine_targets:
            return 1
        if not m["refines_to_uuid"]:
            return 2
        return 3  # refines into something else: the raw form

    best: dict[str, tuple[int, str]] = {}
    for m in materials:
        key = base_name(m["name"])
        r = rank(m)
        if key not in best or r < best[key][0]:
            best[key] = (r, m["uuid"])
    return {key: uuid for key, (_r, uuid) in best.items()}


def fetch_vocab(base_url: str, anon_key: str) -> Vocab:
    """Pull the current-version vocabulary from the shared catalog."""
    headers = {"apikey": anon_key}
    with httpx.Client(base_url=f"{base_url}/rest/v1", headers=headers, timeout=30) as c:
        versions = c.get(
            "/game_versions",
            params={"select": "id", "status": "eq.complete", "order": "id.desc", "limit": 1},
        ).json()
        if not versions:
            raise RuntimeError("no complete game version in catalog")
        vid = versions[0]["id"]

        def all_rows(table: str, params: dict) -> list[dict]:
            rows: list[dict] = []
            offset = 0
            while True:
                page = c.get(
                    f"/{table}",
                    params={**params, "offset": str(offset), "limit": "1000"},
                ).json()
                rows.extend(page)
                if len(page) < 1000:
                    return rows
                offset += 1000

        materials = all_rows(
            "materials",
            {
                "select": "uuid,name,kind,refines_to_uuid",
                "game_version_id": f"eq.{vid}",
                "order": "uuid",
            },
        )
        tier_rows = all_rows(
            "material_quality_tiers",
            {
                "select": "material_uuid,tier_index,quality_value",
                "game_version_id": f"eq.{vid}",
                "order": "material_uuid,tier_index",
            },
        )
        stations = all_rows(
            "locations",
            {
                "select": "uuid,name",
                "game_version_id": f"eq.{vid}",
                "has_storage": "eq.true",
                "order": "uuid",
            },
        )

    # Refinery output is the REFINED form; tier constants key off the
    # raw ore. Map constants onto the refined uuid via refines_to.
    raw_to_refined = {
        m["uuid"]: m["refines_to_uuid"] for m in materials if m["refines_to_uuid"]
    }
    tiers_by_uuid: dict[str, list[int]] = {}
    for t in tier_rows:
        tiers_by_uuid.setdefault(t["material_uuid"], []).append(t["quality_value"])

    names = collapse_material_names(materials)

    tiers: dict[str, tuple[int, ...]] = {}
    for uuid, values in tiers_by_uuid.items():
        constants = tuple(sorted(values))
        tiers[uuid] = constants
        refined = raw_to_refined.get(uuid)
        if refined:
            tiers[refined] = constants

    station_names = {
        s["name"].upper(): s["uuid"]
        for s in stations
        if "PLACEHOLDER" not in s["name"]
    }
    return Vocab(materials=names, tiers=tiers, stations=station_names)


def default_cache_path() -> Path:
    # v2: cache name versions the VOCAB LOGIC — bumping it makes every
    # install refetch (the v1 cache carried the raw-Iron mapping)
    return Path(os.path.expanduser("~")) / ".bosun" / "vocab.v2.json"
