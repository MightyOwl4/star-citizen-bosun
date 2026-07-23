"""User configuration — ~/.bosun/config.json + environment overrides.

API tokens for vision providers live ONLY here (or in env vars) on the
user's machine; nothing token-shaped ever enters the repository.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path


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
    sounds: bool = True
    providers: tuple[Provider, ...] = field(default_factory=tuple)


def config_path() -> Path:
    return Path(os.path.expanduser("~")) / ".bosun" / "config.json"


def load_config(path: Path | None = None) -> Config:
    path = path or config_path()
    data: dict = {}
    if path.exists():
        data = json.loads(path.read_text(encoding="utf-8"))
    providers = tuple(
        Provider(
            id=p["id"],
            kind=p["kind"],
            model=p.get("model", ""),
            api_key=p.get("api_key", ""),
            base_url=p.get("base_url", ""),
        )
        for p in data.get("providers", [])
    )
    return Config(
        supabase_url=os.environ.get("BOSUN_SUPABASE_URL", data.get("supabase_url", "")),
        supabase_key=os.environ.get("BOSUN_SUPABASE_KEY", data.get("supabase_key", "")),
        extractor=os.environ.get("BOSUN_EXTRACTOR", data.get("extractor", "local-ocr")),
        hotkey=data.get("hotkey", "<ctrl>+<alt>+r"),
        sounds=bool(data.get("sounds", True)),
        providers=providers,
    )
