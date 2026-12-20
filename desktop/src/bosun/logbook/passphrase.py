"""The game's telemetry passphrase (Star Citizen 5.0 on).

The game makes one the first time the player sets Game Telemetry to
Yes in its options, and refuses every stream request that does not
carry it. Bosun gets it ONE way: the player copies it in the game and
pastes it into Bosun's Settings. Pasting it is the player's own act of
letting Bosun onto the stream; Bosun never takes it from the game's
profile files, although it sits there in plain text.

It stays on this machine: sealed for this Windows user
(:mod:`bosun.secretstore`) in a file of its own, never written to the
log, never sent anywhere but to the game on 127.0.0.1.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

from bosun import secretstore

MAX_LEN = 128  # the game's own limit


def passphrase_path() -> Path:
    return Path(os.path.expanduser("~")) / ".bosun" / "telemetry.json"


def problem(text: str) -> str | None:
    """Why `text` cannot be the game's passphrase, in words; None = it can.
    (The game allows up to 128 printable ASCII characters, and a request
    header can carry nothing else.)"""
    if not text:
        return "the passphrase is empty"
    if len(text) > MAX_LEN:
        return f"the game's passphrase is at most {MAX_LEN} characters long"
    if any(not 0x20 < ord(c) < 0x7F for c in text):
        return ("the game's passphrase has only plain letters, digits and signs, "
                "without spaces — copy it again from the game's options")
    return None


def load(path: Path | None = None) -> str:
    """The stored passphrase, or "" — nothing stored, or a file this
    account cannot open (copied from another machine): the player
    pastes it again."""
    path = path or passphrase_path()
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ""
    text = secretstore.open_text(raw) or ""
    return text if problem(text) is None else ""


def save(text: str, path: Path | None = None) -> None:
    """Seal and store. Raises ValueError for a text that cannot be the
    passphrase, OSError when the file cannot be written."""
    why = problem(text)
    if why:
        raise ValueError(why)
    path = path or passphrase_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(secretstore.seal_text(text), indent=2), encoding="utf-8")
    try:
        path.chmod(0o600)  # a no-op on NTFS, hence the envelope
    except OSError:
        pass


def forget(path: Path | None = None) -> None:
    """Remove the stored passphrase. Raises OSError when it cannot be."""
    (path or passphrase_path()).unlink(missing_ok=True)
