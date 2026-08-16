"""Global hotkey → single screenshot grab. Passive and external only:
one frame per explicit keypress, never continuous.

The listener prefers Win32 RegisterHotKey over a pynput keyboard hook:
Windows grants foreground-activation rights to a process activated by
a REGISTERED hotkey (the documented SetForegroundWindow exception), so
the confirm dialog may legitimately take focus over the game. A hook
sees the same keys but confers no such right. pynput remains the
fallback when registration fails (combo taken, exotic key, non-Windows).
"""

from __future__ import annotations

import threading
from collections.abc import Callable

import numpy as np

WM_HOTKEY = 0x0312
MOD_NOREPEAT = 0x4000
_MOD_FLAGS = {
    "alt": 0x1,
    "ctrl": 0x2,
    "control": 0x2,
    "shift": 0x4,
    "win": 0x8,
    "cmd": 0x8,
    "super": 0x8,
}


def grab_primary_monitor() -> np.ndarray:
    """One BGR frame of the primary monitor via mss."""
    import mss

    with mss.mss() as sct:
        shot = sct.grab(sct.monitors[1])
        img = np.asarray(shot)  # BGRA
        return img[:, :, :3].copy()


def parse_win_hotkey(hotkey: str) -> tuple[int, int]:
    """pynput-style '<ctrl>+<alt>+r' → (Win32 modifier flags, VK code).
    Raises ValueError for combos RegisterHotKey can't express."""
    mods, vk = 0, None
    for part in hotkey.split("+"):
        token = part.strip().strip("<>").lower()
        if not token:
            raise ValueError(f"empty token in hotkey: {hotkey!r}")
        if token in _MOD_FLAGS:
            mods |= _MOD_FLAGS[token]
        elif len(token) == 1 and token.isalnum():
            vk = ord(token.upper())
        elif token.startswith("f") and token[1:].isdigit() and 1 <= int(token[1:]) <= 24:
            vk = 0x6F + int(token[1:])
        else:
            raise ValueError(f"unsupported hotkey token: {part!r}")
    if vk is None:
        raise ValueError(f"hotkey has no trigger key: {hotkey!r}")
    return mods, vk


class _WinHotkeyListener:
    """RegisterHotKey + message loop on a daemon thread. Lives for the
    process lifetime, exactly like the pynput listener it replaces."""

    def __init__(self, mods: int, vk: int, on_trigger: Callable[[], None]):
        self.registered = threading.Event()
        self.failed = threading.Event()
        self._thread = threading.Thread(
            target=self._run, args=(mods, vk, on_trigger), daemon=True
        )
        self._thread.start()

    def _run(self, mods: int, vk: int, on_trigger: Callable[[], None]) -> None:
        try:
            import ctypes
            from ctypes import wintypes

            user32 = ctypes.windll.user32
            if not user32.RegisterHotKey(None, 1, mods | MOD_NOREPEAT, vk):
                self.failed.set()
                return
            self.registered.set()
            msg = wintypes.MSG()
            while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
                if msg.message == WM_HOTKEY:
                    on_trigger()
            user32.UnregisterHotKey(None, 1)
        except Exception:
            self.failed.set()


def _start_pynput(hotkey: str, on_trigger: Callable[[], None]):
    from pynput import keyboard

    listener = keyboard.GlobalHotKeys({hotkey: on_trigger})
    listener.daemon = True
    listener.start()
    return listener


def start_hotkey_listener(hotkey: str, on_trigger: Callable[[], None]):
    """Returns a live listener; caller keeps it alive alongside the Qt
    loop. RegisterHotKey when possible, pynput hook otherwise."""
    try:
        mods, vk = parse_win_hotkey(hotkey)
    except ValueError:
        return _start_pynput(hotkey, on_trigger)
    listener = _WinHotkeyListener(mods, vk, on_trigger)
    if listener.registered.wait(1.0) and not listener.failed.is_set():
        return listener
    return _start_pynput(hotkey, on_trigger)
