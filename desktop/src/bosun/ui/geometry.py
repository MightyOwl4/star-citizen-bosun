"""Window geometry the user has set, remembered across sessions
(~/.bosun/ui.json). Headless: pure JSON in, JSON out; the Qt side
applies it with a screen check."""

from __future__ import annotations

import json
import os
from dataclasses import asdict, dataclass
from pathlib import Path

MIN_W, MIN_H = 480, 240


@dataclass(frozen=True)
class Geometry:
    width: int
    height: int
    x: int | None = None
    y: int | None = None


def ui_prefs_path() -> Path:
    return Path(os.path.expanduser("~")) / ".bosun" / "ui.json"


def _read(path: Path) -> dict:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def load_geometry(name: str, path: Path | None = None) -> Geometry | None:
    """The remembered geometry for a window, or None (never raises:
    a missing or corrupt file means defaults)."""
    entry = _read(path or ui_prefs_path()).get(name)
    if not isinstance(entry, dict):
        return None
    try:
        w, h = int(entry["width"]), int(entry["height"])
    except (KeyError, TypeError, ValueError):
        return None
    if w < MIN_W or h < MIN_H:
        return None
    x, y = entry.get("x"), entry.get("y")
    pos_ok = isinstance(x, int) and isinstance(y, int)
    return Geometry(w, h, x if pos_ok else None, y if pos_ok else None)


def load_choice(name: str, path: Path | None = None) -> str | None:
    """A remembered choice that is one word (the Settings window's last
    tab), or None. Never raises."""
    value = _read(path or ui_prefs_path()).get(name)
    return value if isinstance(value, str) else None


def save_choice(name: str, value: str, path: Path | None = None) -> None:
    """Best effort; everything else in the file is kept."""
    path = path or ui_prefs_path()
    data = _read(path)
    data[name] = value
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data, indent=1), encoding="utf-8")
    except OSError:
        pass


def save_geometry(name: str, geom: Geometry, path: Path | None = None) -> None:
    """Best effort; other windows' entries are kept."""
    path = path or ui_prefs_path()
    data = _read(path)
    data[name] = {k: v for k, v in asdict(geom).items() if v is not None}
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data, indent=1), encoding="utf-8")
    except OSError:
        pass
