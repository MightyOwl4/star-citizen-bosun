"""Global hotkey → single screenshot grab. Passive and external only:
one frame per explicit keypress, never continuous."""

from __future__ import annotations

from collections.abc import Callable

import numpy as np


def grab_primary_monitor() -> np.ndarray:
    """One BGR frame of the primary monitor via mss."""
    import mss

    with mss.mss() as sct:
        shot = sct.grab(sct.monitors[1])
        img = np.asarray(shot)  # BGRA
        return img[:, :, :3].copy()


def start_hotkey_listener(hotkey: str, on_trigger: Callable[[], None]):
    """pynput global hotkey (e.g. '<ctrl>+<alt>+r'). Returns the
    listener; caller keeps it alive alongside the Qt loop."""
    from pynput import keyboard

    listener = keyboard.GlobalHotKeys({hotkey: on_trigger})
    listener.daemon = True
    listener.start()
    return listener
