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

from bosun import secretstore


@dataclass(frozen=True)
class Provider:
    id: str
    kind: str  # "anthropic" | "openai-compatible"
    model: str
    api_key: str
    base_url: str = ""  # optional override; defaults per kind


@dataclass(frozen=True)
class Config:
    supabase_url: str = ""
    supabase_key: str = ""
    extractor: str = "local-ocr"
    hotkey: str = "<ctrl>+<alt>+r"
    providers: tuple[Provider, ...] = field(default_factory=tuple)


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
    return Config(
        supabase_url=os.environ.get("BOSUN_SUPABASE_URL", data.get("supabase_url", "")),
        supabase_key=os.environ.get("BOSUN_SUPABASE_KEY", data.get("supabase_key", "")),
        extractor=os.environ.get("BOSUN_EXTRACTOR", data.get("extractor", "local-ocr")),
        hotkey=data.get("hotkey", "<ctrl>+<alt>+r"),
        providers=tuple(providers),
    )
