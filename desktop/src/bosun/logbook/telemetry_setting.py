"""The game's telemetry switch: a Windows USER environment variable,
`GRPC_CLIENT_SERVER_ENABLED=true`, read by the game when it starts.

This module reads it, and — only when the player presses the button
in Settings — writes or removes that one value under
HKCU\\Environment and tells Windows the environment changed. Nothing
under the game's folders is touched, and nothing here runs elevated.
"""

from __future__ import annotations

import os

NAME = "GRPC_CLIENT_SERVER_ENABLED"
_KEY = "Environment"
_ON = ("1", "true", "yes", "on")


def supported() -> bool:
    return os.name == "nt"


def is_enabled() -> bool:
    """What a game started NOW would see (the stored user value)."""
    if not supported():
        return False
    import winreg

    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, _KEY) as key:
            value, _type = winreg.QueryValueEx(key, NAME)
    except OSError:
        return False
    return str(value).strip().lower() in _ON


def set_enabled(on: bool) -> None:
    """Write (or remove) the one value. Raises OSError on failure."""
    if not supported():
        raise OSError("the telemetry setting exists on Windows only")
    import winreg

    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, _KEY, 0, winreg.KEY_SET_VALUE) as key:
        if on:
            winreg.SetValueEx(key, NAME, 0, winreg.REG_SZ, "true")
        else:
            try:
                winreg.DeleteValue(key, NAME)
            except FileNotFoundError:
                pass
    _broadcast()


def _broadcast() -> None:
    """WM_SETTINGCHANGE 'Environment': programs started from now on
    (the launcher, once restarted) see the new value."""
    import ctypes

    HWND_BROADCAST, WM_SETTINGCHANGE, SMTO_ABORTIFHUNG = 0xFFFF, 0x001A, 0x0002
    result = ctypes.c_ulong()
    ctypes.windll.user32.SendMessageTimeoutW(
        HWND_BROADCAST, WM_SETTINGCHANGE, 0, "Environment", SMTO_ABORTIFHUNG, 2000,
        ctypes.byref(result))
