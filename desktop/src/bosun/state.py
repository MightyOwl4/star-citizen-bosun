"""Small persisted app state (`~/.bosun/state.json`): things the app
remembers between runs that are neither config nor preferences — the
last confirmed box-scan location (042: the kiosk does not name it).
"""

from __future__ import annotations

import json
import os
from pathlib import Path

LAST_BOX_LOCATION = "last_box_location"
HIDE_STARTUP_SKIPPED = "hide_startup_skipped"
CAPTURES_AGE_RULE = "captures_age_rule"


def state_path() -> Path:
    return Path(os.path.expanduser("~")) / ".bosun" / "state.json"


def load_state(path: Path | None = None) -> dict:
    p = path or state_path()
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def save_state(data: dict, path: Path | None = None) -> None:
    p = path or state_path()
    try:
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(data, indent=1) + "\n", encoding="utf-8")
    except OSError:
        pass  # state is a convenience, never a dependency


def last_box_location(path: Path | None = None) -> tuple[str, str] | None:
    """(name, uuid) of the last confirmed box-scan location, or None."""
    entry = load_state(path).get(LAST_BOX_LOCATION)
    if isinstance(entry, dict) and entry.get("name") and entry.get("uuid"):
        return str(entry["name"]), str(entry["uuid"])
    return None


def remember_box_location(name: str, uuid: str, path: Path | None = None) -> None:
    data = load_state(path)
    data[LAST_BOX_LOCATION] = {"name": name, "uuid": uuid}
    save_state(data, path)


def startup_skipped_hidden(path: Path | None = None) -> bool:
    """Did the player tick "Don't show this again" on the notice that
    the startup command was not run because the helper already
    answered? (Failures are never hidden.)"""
    return load_state(path).get(HIDE_STARTUP_SKIPPED) is True


def hide_startup_skipped(path: Path | None = None) -> None:
    data = load_state(path)
    data[HIDE_STARTUP_SKIPPED] = True
    save_state(data, path)


def captures_age_rule_known(path: Path | None = None) -> bool:
    """Has the captures' age limit been put to the player (or found
    nothing to delete)? Until then it deletes nothing: the limit came
    with 1.0, and captures kept from before it are not removed behind
    the player's back."""
    return load_state(path).get(CAPTURES_AGE_RULE) is True


def accept_captures_age_rule(path: Path | None = None) -> None:
    data = load_state(path)
    data[CAPTURES_AGE_RULE] = True
    save_state(data, path)
