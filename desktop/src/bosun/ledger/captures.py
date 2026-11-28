"""Capture retention (feature 041): every capture image kept locally
with JSON sidecars for what each reader saw and what the user
confirmed. This folder IS the labeled corpus — the replay harness
scores readers against it — and the debug evidence when a read goes
wrong. Pruned to the last N captures (a setting); the user can delete
anything in it at any time.

Layout: ~/.bosun/captures/<stem>.png plus <stem>.<kind>.json where
kind ∈ {ocr, helper, merged, confirmed, dismissed}. One capture = one
stem; the image and its sidecars are pruned together.

A box sweep (042) retains its sharpest frame as the image and one
tooltip crop per tile beside it, `<stem>.tip<N>.png` with N the
crop's frame index (the sidecars' `frame_index` points at it).
"""

from __future__ import annotations

import json
import os
import re
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np

KINDS = ("ocr", "helper", "merged", "confirmed", "dismissed")
_STEM = re.compile(
    r"^(?P<stem>\d{8}-\d{6}(?:-\d+)?-[a-z]+)(?:\.(?P<kind>[a-z]+\d*))?\.(png|json)$"
)
CROP_KIND = "tip"
MISS_KIND = "miss"  # a frame's finder window when no tooltip was found
TORN_KIND = "torn"  # the window when a tooltip was found but read torn


def default_captures_dir() -> Path:
    return Path(os.path.expanduser("~")) / ".bosun" / "captures"


def _stem_for(source: str, when: datetime, base: Path) -> str:
    safe = re.sub(r"[^a-z]", "", source.lower()) or "capture"
    stem = f"{when.strftime('%Y%m%d-%H%M%S')}-{safe}"
    if not (base / f"{stem}.png").exists():
        return stem
    # two captures within one second (file feed): disambiguate
    n = 2
    while (base / f"{when.strftime('%Y%m%d-%H%M%S')}-{n}-{safe}.png").exists():
        n += 1
    return f"{when.strftime('%Y%m%d-%H%M%S')}-{n}-{safe}"


def retain_image(
    img_bgr: np.ndarray,
    source: str,
    *,
    base: Path | None = None,
    keep: int = 200,
    now: datetime | None = None,
) -> Path | None:
    """Write the capture losslessly and prune to ``keep`` captures.
    Returns the image path, or None when nothing could be written —
    retention is garnish for the capture flow, never a dependency."""
    base = base or default_captures_dir()
    try:
        base.mkdir(parents=True, exist_ok=True)
        stem = _stem_for(source, now or datetime.now(), base)
        path = base / f"{stem}.png"
        ok, buf = cv2.imencode(".png", img_bgr)
        if not ok:
            return None
        path.write_bytes(buf.tobytes())
        prune(base, keep)
        return path
    except OSError:
        return None


def retain_result(image_path: Path | None, kind: str, payload: dict) -> Path | None:
    """Sidecar next to the image: ``<stem>.<kind>.json``."""
    if image_path is None:
        return None
    if kind not in KINDS:
        raise ValueError(f"unknown sidecar kind {kind!r}")
    path = image_path.with_name(f"{image_path.stem}.{kind}.json")
    try:
        path.write_text(json.dumps(payload, indent=1) + "\n", encoding="utf-8")
        return path
    except OSError:
        return None


def retain_crops(image_path: Path | None, crops: dict[int, np.ndarray],
                 kind: str = CROP_KIND) -> dict[int, Path]:
    """Crops beside a sweep's image: ``<stem>.tip<N>.png`` per frame
    index (``kind`` names another set, e.g. the misses' finder windows
    as ``.miss<N>``). Pruned with the image. Best effort, like the image."""
    out: dict[int, Path] = {}
    if image_path is None:
        return out
    for index, crop in crops.items():
        path = image_path.with_name(f"{image_path.stem}.{kind}{index}.png")
        try:
            ok, buf = cv2.imencode(".png", crop)
            if ok:
                path.write_bytes(buf.tobytes())
                out[index] = path
        except (OSError, cv2.error):
            continue
    return out


def crop_path(files: dict[str, Path], index: int) -> Path | None:
    """The retained crop for a frame index in a `list_captures` entry."""
    return files.get(f"{CROP_KIND}{index}")


def list_captures(base: Path | None = None) -> list[tuple[str, dict[str, Path]]]:
    """[(stem, {"png": path, "<kind>": sidecar, ...})], oldest first."""
    base = base or default_captures_dir()
    if not base.exists():
        return []
    by_stem: dict[str, dict[str, Path]] = {}
    for p in base.iterdir():
        m = _STEM.match(p.name)
        if not m:
            continue
        entry = by_stem.setdefault(m.group("stem"), {})
        entry[m.group("kind") or "png"] = p
    # stems embed the timestamp, so lexical order is chronological
    return sorted(by_stem.items())


def prune(base: Path, keep: int) -> int:
    """Delete the oldest captures beyond ``keep``; returns files removed."""
    if keep < 0:
        return 0
    entries = list_captures(base)
    removed = 0
    for _stem, files in entries[: max(0, len(entries) - keep)]:
        for p in files.values():
            try:
                p.unlink()
                removed += 1
            except OSError:
                pass
    return removed
