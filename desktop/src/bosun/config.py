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
class Startup:
    """The startup command (feature 049): one shell line the player
    sets, run at start to bring the vision helper up when nothing
    answers its endpoint. Empty = no command."""

    command: str = ""
    wait_s: float = 60.0  # how long the endpoint gets to answer after it


@dataclass(frozen=True)
class Logbook:
    """Feature 056. `consent`: 0 = never asked, -1 = declined, N = the
    version of the event list the player agreed to (asked again when
    the list grows). Nothing is read while it is below the current
    version."""

    consent: int = 0
    location_balance: bool = True
    inventory_purchases: bool = True
    game_log_path: str = ""  # empty = found in the usual install places


@dataclass(frozen=True)
class UexMonitor:
    """Feature 072: a Windows notification when one of the player's
    watches (made on the website) found a listing. Off until switched
    on. `quiet_min`: the least time between two notifications — what
    arrives meanwhile is said together when it is over. `sound`: a
    cue with the notification — Windows holds the notification back
    while a game fills the screen, a sound still reaches the player."""

    enabled: bool = False
    quiet_min: int = 5
    sound: bool = True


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
    # a collecting session with no shot for this long ends by itself
    # (F-37: a forgotten one grabbed on every tap of the snapshot key); 0 = never
    sweep_idle_s: float = 300.0
    # the vision helper reads settled shots while the player is still
    # collecting (075); off = it is asked only at Done, as before
    read_ahead: bool = True
    # how a read stands against the rest of the machine, the game included
    # (`"ocr": {"priority": …}`): low | normal | high, for the read only
    ocr_priority: str = "normal"
    providers: tuple[Provider, ...] = field(default_factory=tuple)
    helper: Helper = field(default_factory=Helper)
    startup: Startup = field(default_factory=Startup)
    logbook: Logbook = field(default_factory=Logbook)
    uex_monitor: UexMonitor = field(default_factory=UexMonitor)
    captures_keep: int = 200  # retained captures (feature 041); 0 keeps none
    # …and none older than this many days (F-37: a frame of the game shows
    # other players' names and chat); 0 = no age limit, the count alone
    captures_max_age_days: int = 30
    # extended box-scan evidence (042): a per-frame log in the sidecar and
    # the finder window of every shot that read no tooltip, kept as crops.
    # Off by default (space, and nobody needs it but a debugging session);
    # `"captures": {"evidence": true}` or BOSUN_EVIDENCE=1 turns it on
    captures_evidence: bool = False
    # the event overlay (ui/overlay.py) shown from the start. Off by default:
    # it is a troubleshooting readout, and the tray menu still shows or
    # hides it for the session either way
    overlay_enabled: bool = False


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
    ocr = data.get("ocr", {}) or {}
    st = data.get("startup", {}) or {}
    startup = Startup(command=str(st.get("command") or "").strip(),
                      wait_s=max(1.0, float(st.get("wait_s", Startup.wait_s))))
    lb = data.get("logbook", {}) or {}
    try:
        consent = int(lb.get("consent", 0))
    except (TypeError, ValueError):
        consent = 0
    logbook = Logbook(
        consent=consent,
        location_balance=bool(lb.get("location_balance", True)),
        inventory_purchases=bool(lb.get("inventory_purchases", True)),
        game_log_path=str(lb.get("game_log_path") or "").strip(),
    )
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
        sweep_idle_s=max(0.0, float(sweep.get("idle_s", Config.sweep_idle_s))),
        read_ahead=bool(sweep.get("read_ahead", Config.read_ahead)),
        ocr_priority=(ocr.get("priority") if ocr.get("priority") in OCR_PRIORITIES
                      else Config.ocr_priority),
        providers=tuple(providers),
        helper=helper,
        startup=startup,
        logbook=logbook,
        uex_monitor=_uex_monitor(data.get("uex_monitor")),
        captures_keep=max(0, int(captures.get("keep", 200))),
        captures_max_age_days=max(0, int(captures.get("max_age_days",
                                                      Config.captures_max_age_days))),
        captures_evidence=(os.environ["BOSUN_EVIDENCE"] not in ("", "0", "false", "no")
                           if "BOSUN_EVIDENCE" in os.environ
                           else bool(captures.get("evidence", False))),
        overlay_enabled=bool((data.get("overlay") or {}).get("enabled", False)),
    )


def _uex_monitor(raw: object) -> UexMonitor:
    um = raw if isinstance(raw, dict) else {}
    try:
        quiet = int(um.get("quiet_min", UexMonitor.quiet_min))
    except (TypeError, ValueError):
        quiet = UexMonitor.quiet_min
    return UexMonitor(enabled=bool(um.get("enabled", False)), quiet_min=min(120, max(0, quiet)),
                      sound=bool(um.get("sound", True)))


# ---- the settings dialog's contract (feature 049) ----------------------
#
# The dialog edits a fixed set of keys; the file stays the source of
# truth and hand-editable. (section | None, key) → the default. A value
# equal to its default is REMOVED from the file rather than pinned, so
# a later change of defaults still reaches the player.

SettingKey = tuple[str | None, str]

SETTINGS: dict[SettingKey, object] = {
    ("startup", "command"): Startup.command,
    ("startup", "wait_s"): Startup.wait_s,
    ("helper", "enabled"): Helper.enabled,
    ("helper", "base_url"): Helper.base_url,
    ("helper", "model"): Helper.model,
    ("helper", "timeout_s"): Helper.timeout_s,
    (None, "hotkey"): Config.hotkey,
    ("sweep", "hotkey"): Config.sweep_hotkey,
    ("sweep", "mode"): Config.sweep_mode,
    ("sweep", "snap_key"): Config.snap_key,
    ("sweep", "page_key"): Config.page_key,
    ("sweep", "read_ahead"): Config.read_ahead,
    ("ocr", "priority"): Config.ocr_priority,
    ("captures", "keep"): Config.captures_keep,
    ("captures", "max_age_days"): Config.captures_max_age_days,
    ("captures", "evidence"): Config.captures_evidence,
    ("overlay", "enabled"): Config.overlay_enabled,
    ("uex_monitor", "enabled"): UexMonitor.enabled,
    ("uex_monitor", "quiet_min"): UexMonitor.quiet_min,
    ("uex_monitor", "sound"): UexMonitor.sound,
    ("logbook", "consent"): Logbook.consent,
    ("logbook", "location_balance"): Logbook.location_balance,
    ("logbook", "inventory_purchases"): Logbook.inventory_purchases,
    ("logbook", "game_log_path"): Logbook.game_log_path,
}

SWEEP_MODES = ("snap", "dwell", "hold")
# the Settings window's tabs (075), in order
SETTINGS_TABS = ("General", "Scanning", "Logbook", "Notifications")
# what a problem's sentence starts with → the tab its field is on
_PROBLEM_TABS = (
    ("refinery hotkey", "General"), ("box-scan chord", "General"),
    ("the refinery hotkey", "General"), ("startup wait", "General"),
    ("scan mode", "Scanning"), ("OCR priority", "Scanning"),
    ("snapshot key", "Scanning"), ("page key", "Scanning"),
    ("the snapshot key", "Scanning"), ("helper", "Scanning"),
    ("captures", "Scanning"), ("game log", "Logbook"),
)


def problem_tab(problem: str) -> str | None:
    """The tab a problem from `settings_problems` belongs to; None when
    it is about no field (the file could not be written)."""
    for start, tab in _PROBLEM_TABS:
        if problem.startswith(start):
            return tab
    return None
OCR_PRIORITIES = ("low", "normal", "high")

# settings an environment variable wins over (the dialog greys them)
_ENV_OVERRIDES: dict[SettingKey, str] = {
    ("helper", "enabled"): "BOSUN_HELPER",
    ("helper", "base_url"): "BOSUN_HELPER_URL",
    ("helper", "model"): "BOSUN_HELPER_MODEL",
    ("captures", "evidence"): "BOSUN_EVIDENCE",
}


def env_overrides() -> dict[SettingKey, str]:
    """The settings an environment variable currently overrides → its name."""
    return {k: name for k, name in _ENV_OVERRIDES.items() if name in os.environ}


def _read_file(path: Path) -> dict:
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    return data if isinstance(data, dict) else {}


def read_settings(path: Path | None = None) -> dict[SettingKey, object]:
    """The dialog's values as the FILE has them (defaults filled in,
    environment overrides NOT applied — the dialog edits the file)."""
    data = _read_file(path or config_path())
    out: dict[SettingKey, object] = {}
    for (section, key), default in SETTINGS.items():
        holder = data if section is None else (data.get(section) or {})
        out[(section, key)] = holder[key] if isinstance(holder, dict) and key in holder else default
    return out


def apply_settings(data: dict, values: dict[SettingKey, object]) -> dict:
    """`data` (the parsed file) with the dialog's values written in:
    non-default set, default removed, an emptied section dropped.
    Everything the dialog does not own is carried over untouched."""
    out = json.loads(json.dumps(data))  # deep copy; the file is plain JSON
    for (section, key), value in values.items():
        if (section, key) not in SETTINGS:
            continue
        default = SETTINGS[(section, key)]
        holder = out if section is None else out.get(section)
        if value == default and type(value) is type(default):
            if isinstance(holder, dict):
                holder.pop(key, None)
                if section is not None and not holder:
                    del out[section]
            continue
        if section is None:
            out[key] = value
        else:
            if not isinstance(holder, dict):
                holder = out[section] = {}
            holder[key] = value
    return out


def save_settings(values: dict[SettingKey, object], path: Path | None = None) -> None:
    """Write the dialog's values into config.json. Raises OSError /
    ValueError (unreadable or broken file) — the dialog says so."""
    path = path or config_path()
    data = apply_settings(_read_file(path), values)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    try:
        path.chmod(0o600)
    except OSError:
        pass


def _hotkey_ok(hotkey: str) -> bool:
    from bosun.capture.hotkey import parse_win_hotkey

    try:
        parse_win_hotkey(hotkey)
        return True
    except ValueError:
        pass
    try:  # combos RegisterHotKey cannot express may still suit the hook
        from pynput import keyboard

        keyboard.HotKey.parse(hotkey)
        return True
    except Exception:  # noqa: BLE001 — unparsable, or no pynput backend here
        return False


def settings_problems(values: dict[SettingKey, object]) -> list[str]:
    """Why these values cannot be saved, in words; [] = fine."""
    from bosun.capture.dwell import VK

    problems: list[str] = []
    refinery = str(values.get((None, "hotkey"), "")).strip()
    scan = str(values.get(("sweep", "hotkey"), "")).strip()
    for label, hk in (("refinery hotkey", refinery), ("box-scan chord", scan)):
        if not hk or not _hotkey_ok(hk):
            problems.append(f"{label}: {hk or '(empty)'} is not a hotkey Bosun can use — "
                            "write it like <ctrl>+<alt>+r")
    if refinery and refinery.lower() == scan.lower():
        problems.append("the refinery hotkey and the box-scan chord are the same")
    if values.get(("sweep", "mode")) not in SWEEP_MODES:
        problems.append(f"scan mode must be one of {', '.join(SWEEP_MODES)}")
    if values.get(("ocr", "priority")) not in OCR_PRIORITIES:
        problems.append(f"OCR priority must be one of {', '.join(OCR_PRIORITIES)}")
    for label, k in (("snapshot key", ("sweep", "snap_key")), ("page key", ("sweep", "page_key"))):
        v = values.get(k)
        if v is not None and str(v).lower() not in VK:
            problems.append(f"{label}: {v} is not a key name Bosun knows "
                            f"({', '.join(sorted(VK))})")
    snap, page = values.get(("sweep", "snap_key")), values.get(("sweep", "page_key"))
    if snap is not None and snap == page:
        problems.append("the snapshot key and the page key are the same")
    url = str(values.get(("helper", "base_url"), "")).strip()
    if not url.lower().startswith(("http://", "https://")):
        problems.append("helper endpoint must start with http:// or https://")
    if not str(values.get(("helper", "model"), "")).strip():
        problems.append("helper model name is empty — give the name the endpoint lists it under")
    for label, k, low in (("helper timeout", ("helper", "timeout_s"), 1),
                          ("startup wait", ("startup", "wait_s"), 1),
                          ("captures kept", ("captures", "keep"), 0),
                          ("captures' age limit", ("captures", "max_age_days"), 0)):
        v = values.get(k)
        if isinstance(v, bool) or not isinstance(v, (int, float)) or v < low:
            problems.append(f"{label} must be a number of at least {low}")
    log_path = str(values.get(("logbook", "game_log_path"), "") or "").strip()
    if log_path and not Path(log_path).exists():
        problems.append(f"game log: {log_path} does not exist — leave it empty and Bosun "
                        "finds it")
    return problems
