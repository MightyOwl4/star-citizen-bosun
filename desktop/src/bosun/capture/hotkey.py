"""Global hotkey → single screenshot grab. Passive and external only:
one frame per explicit keypress, never continuous — and only while the
game is the window in front (`grab_game_screen`, F-37): the chord
pressed over a browser or a chat window grabs nothing.

The listener runs BOTH Win32 RegisterHotKey and a pynput keyboard hook
when it can, behind a shared debounce:

- RegisterHotKey, because Windows grants foreground-activation rights to
  a process activated by a REGISTERED hotkey (the documented
  SetForegroundWindow exception), so the confirm dialog may legitimately
  take focus over the game. But a foreground app that registered raw
  input with RIDEV_NOHOTKEYS suppresses WM_HOTKEY delivery system-wide
  while it holds focus — Star Citizen does this since the EAC-era input
  rework, so the registered hotkey goes dead exactly when in-game.
- The hook, because it observes the physical chord upstream of hotkey
  dispatch and keeps working under RIDEV_NOHOTKEYS. It confers no
  focus right and is listen-only (never consumes or synthesizes input).

On an ordinary desktop both fire for one press; the debounce collapses
that to one capture. pynput alone remains the fallback when registration
fails (combo taken, exotic key, non-Windows).
"""

from __future__ import annotations

import threading
import time
from collections.abc import Callable

import numpy as np

from bosun.capture.game_window import game_in_front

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


def grab_game_screen(
    in_front: Callable[[], bool] | None = None,
    grab: Callable[[], np.ndarray] | None = None,
) -> np.ndarray | None:
    """THE grab of every trigger — the refinery hotkey, a collecting
    session's shots, a sweep's frames: one frame of the primary monitor
    when the game is the window in front, else None and the screen is
    not read at all. The test is the overlay's own (`game_window`): a
    passive question to Windows about which window is in front."""
    if not (in_front or game_in_front)():
        return None
    return (grab or grab_primary_monitor)()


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

    def __init__(self, mods: int, vk: int, on_trigger: Callable[[], None], hotkey_id: int = 1):
        self.registered = threading.Event()
        self.failed = threading.Event()
        self._id = hotkey_id  # one id per chord: 1 refinery, 2 sweep (042)
        self._thread = threading.Thread(
            target=self._run, args=(mods, vk, on_trigger), daemon=True
        )
        self._thread.start()

    def _run(self, mods: int, vk: int, on_trigger: Callable[[], None]) -> None:
        try:
            import ctypes
            from ctypes import wintypes

            user32 = ctypes.windll.user32
            if not user32.RegisterHotKey(None, self._id, mods | MOD_NOREPEAT, vk):
                self.failed.set()
                return
            self.registered.set()
            msg = wintypes.MSG()
            while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
                if msg.message == WM_HOTKEY:
                    on_trigger()
            user32.UnregisterHotKey(None, self._id)
        except Exception:
            self.failed.set()


def _start_pynput(hotkey: str, on_trigger: Callable[[], None]):
    from pynput import keyboard

    listener = keyboard.GlobalHotKeys({hotkey: on_trigger})
    listener.daemon = True
    listener.start()
    return listener


def debounced(fn: Callable[[], None], window: float = 0.3) -> Callable[[], None]:
    """One call per `window` seconds: the registered hotkey and the hook
    both see the same physical press, and one capture must come of it."""
    lock = threading.Lock()
    last = 0.0

    def wrapper() -> None:
        nonlocal last
        with lock:
            now = time.monotonic()
            if now - last < window:
                return
            last = now
        fn()

    return wrapper


class HotkeyListener:
    """Holds every live trigger mechanism; caller keeps it alive.
    `mechanisms` says what actually armed — surface it in the UI so a
    silent fallback is never invisible again."""

    def __init__(self, mechanisms: tuple[str, ...], holds: tuple):
        self.mechanisms = mechanisms
        self._holds = holds


def start_hotkey_listener(hotkey: str, on_trigger: Callable[[], None], *,
                          hotkey_id: int = 1) -> HotkeyListener:
    """Returns a live listener; caller keeps it alive alongside the Qt
    loop. RegisterHotKey plus the hook when possible (see module
    docstring for why both), pynput hook alone otherwise. `hotkey_id`
    is the RegisterHotKey slot: 1 refinery, 2 the box scan (042)."""
    trigger = debounced(on_trigger)
    try:
        mods, vk = parse_win_hotkey(hotkey)
    except ValueError:
        return HotkeyListener(("keyboard-hook",), (_start_pynput(hotkey, trigger),))
    win = _WinHotkeyListener(mods, vk, trigger, hotkey_id=hotkey_id)
    if win.registered.wait(1.0) and not win.failed.is_set():
        hook = _start_pynput(hotkey, trigger)
        return HotkeyListener(("registered-hotkey", "keyboard-hook"), (win, hook))
    return HotkeyListener(("keyboard-hook",), (_start_pynput(hotkey, trigger),))
