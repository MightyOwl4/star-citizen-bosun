import pytest

from bosun.capture import hotkey as hk
from bosun.capture.hotkey import debounced, parse_win_hotkey, start_hotkey_listener


def test_parse_default_hotkey():
    mods, vk = parse_win_hotkey("<ctrl>+<alt>+r")
    assert mods == 0x2 | 0x1
    assert vk == ord("R")


def test_parse_shift_win_and_fkeys():
    assert parse_win_hotkey("<shift>+<win>+5") == (0x4 | 0x8, ord("5"))
    assert parse_win_hotkey("<ctrl>+f12") == (0x2, 0x6F + 12)


@pytest.mark.parametrize("bad", [
    "<ctrl>+<alt>",        # no trigger key
    "<ctrl>+<alt>+space",  # key RegisterHotKey mapping doesn't cover
    "<ctrl>++r",           # empty token
])
def test_parse_rejects_what_it_cannot_express(bad):
    # these fall back to the pynput hook instead of misfiring
    with pytest.raises(ValueError):
        parse_win_hotkey(bad)


def test_debounce_collapses_the_double_fire():
    # registered hotkey + hook both see one physical press
    calls = []
    fire = debounced(lambda: calls.append(1), window=10.0)
    fire()
    fire()
    assert len(calls) == 1


def test_debounce_lets_a_later_press_through(monkeypatch):
    clock = iter([100.0, 100.1, 101.0])
    monkeypatch.setattr(hk.time, "monotonic", lambda: next(clock))
    calls = []
    fire = debounced(lambda: calls.append(1), window=0.3)
    fire()   # t=100.0 → fires
    fire()   # t=100.1 → swallowed (same press, two mechanisms)
    fire()   # t=101.0 → fires
    assert len(calls) == 2


class _FakeWinListener:
    """Stands in for _WinHotkeyListener: registration outcome is fixed."""

    def __init__(self, ok):
        self._ok = ok
        self.trigger = None

    def bind(self, mods, vk, on_trigger, hotkey_id=1):
        import threading

        self.trigger = on_trigger
        self.hotkey_id = hotkey_id
        self.registered = threading.Event()
        self.failed = threading.Event()
        (self.registered if self._ok else self.failed).set()
        return self


def _stub(monkeypatch, *, registration_ok):
    fake = _FakeWinListener(registration_ok)
    hooks = []
    monkeypatch.setattr(hk, "_WinHotkeyListener", fake.bind)
    monkeypatch.setattr(
        hk, "_start_pynput", lambda hotkey, cb: hooks.append(cb) or "hook"
    )
    return fake, hooks


def test_both_mechanisms_arm_when_registration_succeeds(monkeypatch):
    # RIDEV_NOHOTKEYS (Star Citizen in focus) silences WM_HOTKEY; the
    # hook must therefore always run alongside the registered hotkey
    fake, hooks = _stub(monkeypatch, registration_ok=True)
    listener = start_hotkey_listener("<ctrl>+<alt>+r", lambda: None)
    assert listener.mechanisms == ("registered-hotkey", "keyboard-hook")
    assert len(hooks) == 1

    # and both routes share one debounced trigger
    calls = []
    listener2 = start_hotkey_listener("<ctrl>+<alt>+r", lambda: calls.append(1))
    fake.trigger()  # WM_HOTKEY path
    hooks[-1]()     # hook path, same press
    assert len(calls) == 1
    assert listener2.mechanisms == ("registered-hotkey", "keyboard-hook")


def test_hook_alone_when_registration_fails(monkeypatch):
    _, hooks = _stub(monkeypatch, registration_ok=False)
    listener = start_hotkey_listener("<ctrl>+<alt>+r", lambda: None)
    assert listener.mechanisms == ("keyboard-hook",)
    assert len(hooks) == 1


def test_hook_alone_for_unparseable_combo(monkeypatch):
    _, hooks = _stub(monkeypatch, registration_ok=True)
    listener = start_hotkey_listener("<ctrl>+<alt>+space", lambda: None)
    assert listener.mechanisms == ("keyboard-hook",)
    assert len(hooks) == 1


# ---- F-37: only the game is ever grabbed -----------------------------------

def test_nothing_is_grabbed_unless_the_game_is_in_front():
    import numpy as np

    grabs = []

    def grab():
        grabs.append(1)
        return np.zeros((2, 2, 3), np.uint8)

    # a browser, a chat window, the desktop: the screen is not read at all
    assert hk.grab_game_screen(in_front=lambda: False, grab=grab) is None
    assert grabs == []
    frame = hk.grab_game_screen(in_front=lambda: True, grab=grab)
    assert frame is not None and grabs == [1]


def test_the_gate_is_the_overlays_own_foreground_test(monkeypatch):
    from bosun.capture import game_window
    from bosun.ui import overlay

    # one test, not two: the overlay's is the capture gate's
    assert overlay.game_rect is game_window.game_rect
    assert overlay.GAME_TITLE == game_window.GAME_TITLE == "Star Citizen"
    assert game_window.game_in_front() is False  # not on Windows here
    monkeypatch.setattr(game_window, "game_rect", lambda: (0, 0, 5120, 2160))
    assert game_window.game_in_front() is True

    def broken():
        raise OSError("no user32")

    monkeypatch.setattr(game_window, "game_rect", broken)
    assert game_window.game_in_front() is False  # any doubt is a No
    # and with no window in front here, the default gate refuses
    assert hk.grab_game_screen(grab=lambda: 1 / 0) is None


def test_every_trigger_grabs_through_the_gate():
    import inspect

    from bosun.capture.dwell import DwellWatcher
    from bosun.capture.sweep import SweepController

    # the refinery hotkey calls grab_game_screen itself (app.on_hotkey);
    # a collecting session's shots and a sweep's frames default to it
    for cls in (DwellWatcher, SweepController):
        assert inspect.signature(cls.__init__).parameters["grab"].default is hk.grab_game_screen
