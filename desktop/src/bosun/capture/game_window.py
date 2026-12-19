"""Is the game the window in front? THE foreground test — the event
overlay shows itself by it and every screen grab is gated by it
(F-37: a capture hotkey pressed over a browser or a chat window used
to put that window into ~/.bosun/captures).

Passive: it asks Windows which window is in front and for that
window's title and position. Nothing of the game itself is opened,
read or sent anything.
"""

from __future__ import annotations

import os

GAME_TITLE = "Star Citizen"


def game_rect() -> tuple[int, int, int, int] | None:
    """The game window's rectangle in physical pixels when the game is
    the window in front, else None. Asks Windows which window is in
    front and for its title and position — nothing of the game itself
    is opened or read. Elsewhere than Windows: None."""
    if os.name != "nt":
        return None
    import ctypes
    from ctypes import wintypes

    user32 = ctypes.windll.user32
    hwnd = user32.GetForegroundWindow()
    if not hwnd:
        return None
    title = ctypes.create_unicode_buffer(64)
    user32.GetWindowTextW(hwnd, title, 64)
    if title.value.strip() != GAME_TITLE:
        return None
    r = wintypes.RECT()
    if not user32.GetWindowRect(hwnd, ctypes.byref(r)):
        return None
    return r.left, r.top, r.right - r.left, r.bottom - r.top


def game_in_front() -> bool:
    """Whether the game is the foreground window right now. Any doubt
    (not Windows, the question failed) is a No: nothing is grabbed."""
    try:
        return game_rect() is not None
    except Exception:  # noqa: BLE001 — a failed question must read as "not the game"
        return False
