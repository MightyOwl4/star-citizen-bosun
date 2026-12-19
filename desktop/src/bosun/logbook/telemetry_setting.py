"""The game's telemetry switch BEFORE 5.0: a Windows USER environment
variable, `GRPC_CLIENT_SERVER_ENABLED=true`, read by the game when it
starts. Since 5.0 the switch is in the game's own options, and Bosun
no longer offers to write the variable: Settings shows it only where
it is still set, with a button that removes it.

This module reads it, and — only when the player presses that button
— removes that one value under HKCU\\Environment. (`set_enabled(True)`
is kept for the day a build needs the variable after all; no screen
calls it.) Nothing under the game's folders is touched, and nothing
here runs elevated.

No window message is sent about it. The usual companion of such a
write is a WM_SETTINGCHANGE broadcast, and a broadcast goes to every
top-level window — the game's included when it runs. Bosun sends the
game nothing, so the price is paid in patience instead: the shell
reads the stored values when the player signs in to Windows, and only
programs started after that (the launcher, and the game from it) see
the new value. `in_effect` says which side of that sign-in we are on.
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


def in_effect() -> bool:
    """Whether a program started NOW would be handed the stored value.
    A new program gets the environment of whoever starts it, and the
    shell takes the stored values at sign-in; Bosun was started the
    same way, so its own environment shows what the shell holds."""
    return (os.environ.get(NAME, "").strip().lower() in _ON) == is_enabled()
