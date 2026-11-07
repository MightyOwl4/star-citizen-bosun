"""Secrets at rest — DPAPI on Windows, clearly-marked plaintext elsewhere.

``chmod 0o600`` is a no-op on NTFS, so anything under ~/.bosun that
holds a token is wrapped here before it touches disk. On Windows the
bytes go through the user-scope Data Protection API (only this Windows
account on this machine can unwrap them — no key to manage, no new
dependency, ctypes only). Everywhere else (the Linux test container)
the codec is an explicit no-op so the round-trip still works; it is
*named* in the envelope so a file written under one codec is detected
rather than mis-parsed under another.

Envelope::

    {"v": 1, "codec": "dpapi" | "plain", "data": "<base64>"}

Anything that does not unwrap cleanly (wrong codec, other machine,
corrupt blob) reads back as ``None`` — the caller treats that as "no
stored secret" and asks the user again. Never crash on a file that was
fine yesterday.
"""

from __future__ import annotations

import base64
import sys
from typing import Any

ENVELOPE_VERSION = 1
CODEC_DPAPI = "dpapi"
CODEC_PLAIN = "plain"

# Optional entropy mixed into every DPAPI call: a blob protected by
# Bosun can only be unprotected by something that also knows this
# string — it does not add secrecy (the string is public), it keeps
# other DPAPI users on the same account from decrypting our files by
# accident.
_ENTROPY = b"bosun-desktop/secretstore/v1"
_CRYPTPROTECT_UI_FORBIDDEN = 0x01


def codec_name() -> str:
    """Which codec this platform writes and accepts."""
    return CODEC_DPAPI if sys.platform == "win32" else CODEC_PLAIN


# ---- DPAPI (Windows only) ----------------------------------------------


def _dpapi():
    import ctypes
    from ctypes import wintypes

    class DATA_BLOB(ctypes.Structure):  # noqa: N801 (Win32 name)
        _fields_ = [
            ("cbData", wintypes.DWORD),
            ("pbData", ctypes.POINTER(ctypes.c_char)),
        ]

    crypt32 = ctypes.WinDLL("crypt32", use_last_error=True)  # type: ignore[attr-defined]
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)  # type: ignore[attr-defined]
    for fn in (crypt32.CryptProtectData, crypt32.CryptUnprotectData):
        fn.restype = wintypes.BOOL
    kernel32.LocalFree.restype = wintypes.HLOCAL
    kernel32.LocalFree.argtypes = [wintypes.HLOCAL]

    def blob_in(data: bytes):
        buf = ctypes.create_string_buffer(data, len(data))
        return DATA_BLOB(len(data), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char))), buf

    def call(fn, data: bytes) -> bytes:
        blob, keep = blob_in(data)  # `keep` holds the buffer alive
        entropy, keep2 = blob_in(_ENTROPY)
        out = DATA_BLOB()
        ok = fn(
            ctypes.byref(blob),
            None,
            ctypes.byref(entropy),
            None,
            None,
            _CRYPTPROTECT_UI_FORBIDDEN,
            ctypes.byref(out),
        )
        if not ok:
            raise OSError(ctypes.get_last_error(), f"{fn.__name__} failed")
        try:
            return ctypes.string_at(out.pbData, out.cbData)
        finally:
            kernel32.LocalFree(out.pbData)
            del keep, keep2

    return (
        lambda data: call(crypt32.CryptProtectData, data),
        lambda data: call(crypt32.CryptUnprotectData, data),
    )


def protect(plaintext: bytes) -> bytes:
    """Wrap bytes for this user on this machine (DPAPI); identity elsewhere."""
    if codec_name() == CODEC_DPAPI:
        return _dpapi()[0](plaintext)
    return plaintext


def unprotect(blob: bytes) -> bytes:
    """Inverse of :func:`protect`. Raises ``OSError`` when DPAPI refuses."""
    if codec_name() == CODEC_DPAPI:
        return _dpapi()[1](blob)
    return blob


# ---- envelope -----------------------------------------------------------


def seal(plaintext: bytes) -> dict[str, Any]:
    """Protect and wrap in the JSON-serialisable envelope."""
    return {
        "v": ENVELOPE_VERSION,
        "codec": codec_name(),
        "data": base64.b64encode(protect(plaintext)).decode("ascii"),
    }


def is_envelope(obj: Any) -> bool:
    return (
        isinstance(obj, dict)
        and obj.get("v") == ENVELOPE_VERSION
        and isinstance(obj.get("codec"), str)
        and isinstance(obj.get("data"), str)
    )


def open_envelope(obj: Any) -> bytes | None:
    """Unwrap an envelope; ``None`` on any mismatch or failure.

    A codec other than this platform's is a mismatch (a ``dpapi`` blob
    cannot be read off-Windows; a ``plain`` file is not trusted on a
    platform that should have protected it) — the caller re-prompts.
    """
    if not is_envelope(obj) or obj["codec"] != codec_name():
        return None
    try:
        return unprotect(base64.b64decode(obj["data"], validate=True))
    except (OSError, ValueError):
        return None


def seal_text(text: str) -> dict[str, Any]:
    return seal(text.encode("utf-8"))


def open_text(obj: Any) -> str | None:
    raw = open_envelope(obj)
    if raw is None:
        return None
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return None
