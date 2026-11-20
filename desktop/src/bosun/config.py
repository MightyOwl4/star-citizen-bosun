"""User configuration — ~/.bosun/config.json + environment overrides.

API tokens for vision providers live ONLY here (or in env vars) on the
user's machine; nothing token-shaped ever enters the repository.

The file stays hand-editable JSON; only each provider's ``api_key`` is
wrapped in a :mod:`bosun.secretstore` envelope (DPAPI on Windows). A
key typed in as a plain string is accepted once and the file is
rewritten with that field sealed — one-way upgrade, everything else in
the file untouched. An envelope this account cannot open (copied from
another machine, other codec) reads as an empty key.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path

from bosun import _defaults, secretstore


@dataclass(frozen=True)
class Provider:
    id: str
    kind: str  # "anthropic" | "openai-compatible"
    model: str
    api_key: str
    base_url: str = ""  # optional override; defaults per kind


@dataclass(frozen=True)
class Helper:
    """The vision helper (feature 041): a user-run local inference
    endpoint read IN PARALLEL with local OCR. Defaults fit an ollama
    install with the model pulled; when nothing answers the probe,
    the app simply runs OCR-only and says so."""

    enabled: bool = True
    base_url: str = "http://127.0.0.1:11434"  # not localhost: see client.normalize_base_url
    model: str = "qwen3-vl:8b-instruct"  # the bare :8b tag is the thinking checkpoint (T0)
    timeout_s: float = 30.0


@dataclass(frozen=True)
class Config:
    supabase_url: str = ""
    supabase_key: str = ""
    extractor: str = "local-ocr"
    hotkey: str = "<ctrl>+<alt>+r"
    # the box scan (042): the chord toggles a collecting session. "snap"
    # (default, owner's pick after the third field test) — a shot per tap
    # of the snapshot key; "dwell" — also one shot each time the cursor
    # rests on a tile; "hold" — the chord held captures a burst at `fps`
    sweep_hotkey: str = "<ctrl>+<alt>+z"
    sweep_mode: str = "snap"
    sweep_fps: float = 4.0
    sweep_max_s: float = 20.0
    dwell_s: float = 0.4
    dwell_still_px: int = 4
    dwell_move_px: int = 40
    dwell_retry_s: float = 0.35
    dwell_retries: int = 4
    snap_key: str | None = "lshift"  # the snapshot key while collecting; null = none
    snap_delay_s: float = 0.2  # the beat between the key and the grab (chips fade in)
    page_key: str | None = "rshift"  # the page key: scrolled the warehouse; null = none
    providers: tuple[Provider, ...] = field(default_factory=tuple)
    helper: Helper = field(default_factory=Helper)
    captures_keep: int = 200  # retained captures (feature 041); 0 keeps none
    # extended box-scan evidence (042): a per-frame log in the sidecar and
    # the finder window of every shot that read no tooltip, kept as crops.
    # Off by default (space, and nobody needs it but a debugging session);
    # `"captures": {"evidence": true}` or BOSUN_EVIDENCE=1 turns it on
    captures_evidence: bool = False


def config_path() -> Path:
    return Path(os.path.expanduser("~")) / ".bosun" / "config.json"


def _read_api_key(entry: dict) -> tuple[str, bool]:
    """(key, needs_sealing) for one provider entry's ``api_key`` field."""
    raw = entry.get("api_key")
    if raw is None or raw == "":
        return "", False
    if isinstance(raw, str):
        return raw, True  # plaintext on disk: use it, then seal it
    if secretstore.is_envelope(raw):
        return secretstore.open_text(raw) or "", False
    return "", False  # unknown shape: no key rather than a crash


def _seal_api_keys(path: Path, data: dict) -> None:
    """Rewrite config.json with every plain api_key sealed; best-effort."""
    for p in data.get("providers", []):
        key = p.get("api_key")
        if isinstance(key, str) and key:
            p["api_key"] = secretstore.seal_text(key)
    try:
        path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
        path.chmod(0o600)  # no-op on NTFS, harmless elsewhere
    except OSError:
        pass


def load_config(path: Path | None = None) -> Config:
    path = path or config_path()
    data: dict = {}
    if path.exists():
        data = json.loads(path.read_text(encoding="utf-8"))
    providers = []
    migrate = False
    for p in data.get("providers", []):
        api_key, plain = _read_api_key(p)
        migrate = migrate or plain
        providers.append(
            Provider(
                id=p["id"],
                kind=p["kind"],
                model=p.get("model", ""),
                api_key=api_key,
                base_url=p.get("base_url", ""),
            )
        )
    if migrate:
        _seal_api_keys(path, data)
    h = data.get("helper", {}) or {}
    env_enabled = os.environ.get("BOSUN_HELPER")
    helper = Helper(
        enabled=(env_enabled not in ("0", "false", "off")) if env_enabled is not None
        else bool(h.get("enabled", True)),
        base_url=os.environ.get("BOSUN_HELPER_URL", h.get("base_url", Helper.base_url)),
        model=os.environ.get("BOSUN_HELPER_MODEL", h.get("model", Helper.model)),
        timeout_s=float(h.get("timeout_s", Helper.timeout_s)),
    )
    captures = data.get("captures", {}) or {}
    sweep = data.get("sweep", {}) or {}
    return Config(
        # env > config.json > the defaults stamped into a release build
        supabase_url=(os.environ.get("BOSUN_SUPABASE_URL") or data.get("supabase_url")
                      or _defaults.SUPABASE_URL),
        supabase_key=(os.environ.get("BOSUN_SUPABASE_KEY") or data.get("supabase_key")
                      or _defaults.SUPABASE_KEY),
        extractor=os.environ.get("BOSUN_EXTRACTOR", data.get("extractor", "local-ocr")),
        hotkey=data.get("hotkey", "<ctrl>+<alt>+r"),
        sweep_hotkey=sweep.get("hotkey", Config.sweep_hotkey),
        sweep_mode=(sweep.get("mode") if sweep.get("mode") in ("dwell", "hold", "snap")
                    else Config.sweep_mode),
        sweep_fps=max(0.5, float(sweep.get("fps", Config.sweep_fps))),
        sweep_max_s=max(0.5, float(sweep.get("max_s", Config.sweep_max_s))),
        dwell_s=max(0.1, float(sweep.get("dwell_s", Config.dwell_s))),
        dwell_still_px=max(0, int(sweep.get("still_px", Config.dwell_still_px))),
        dwell_move_px=max(0, int(sweep.get("move_px", Config.dwell_move_px))),
        dwell_retry_s=max(0.1, float(sweep.get("retry_s", Config.dwell_retry_s))),
        dwell_retries=max(0, int(sweep.get("retries", Config.dwell_retries))),
        snap_key=((str(sweep["snap_key"]).lower() or None) if sweep.get("snap_key") else None)
        if "snap_key" in sweep else Config.snap_key,
        snap_delay_s=max(0.0, float(sweep.get("snap_delay_s", Config.snap_delay_s))),
        page_key=((str(sweep["page_key"]).lower() or None) if sweep.get("page_key") else None)
        if "page_key" in sweep else Config.page_key,
        providers=tuple(providers),
        helper=helper,
        captures_keep=max(0, int(captures.get("keep", 200))),
        captures_evidence=(os.environ["BOSUN_EVIDENCE"] not in ("", "0", "false", "no")
                           if "BOSUN_EVIDENCE" in os.environ
                           else bool(captures.get("evidence", False))),
    )
