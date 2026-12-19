"""Hold-to-sweep capture (042): chord tracking, cadence, cap, modes."""

from __future__ import annotations

import numpy as np

from bosun.capture import sweep as sw
from bosun.capture.sweep import HoldTracker, Sweep, SweepController, start_sweep_listener

CHORD = frozenset({"ctrl", "alt", "b"})


# ---- HoldTracker ----------------------------------------------------------

def test_chord_fires_down_once_and_up_on_first_release():
    events = []
    t = HoldTracker(CHORD, lambda: events.append("down"), lambda: events.append("up"))
    t.press("ctrl")
    t.press("alt")
    assert events == []
    t.press("b")
    assert events == ["down"]
    t.press("b")  # key repeat while held
    t.press("b")
    assert events == ["down"]
    t.release("b")
    assert events == ["down", "up"]
    t.release("alt")  # the rest letting go is not a second release
    t.release("ctrl")
    assert events == ["down", "up"]


def test_unrelated_keys_and_re_press_cycle():
    events = []
    t = HoldTracker(CHORD, lambda: events.append("down"), lambda: events.append("up"))
    t.press("ctrl")
    t.press("alt")
    t.press("x")  # typing with modifiers held is not the chord
    assert events == []
    t.press("b")
    t.release("ctrl")
    assert events == ["down", "up"]
    t.press("ctrl")  # alt + b still held: pressing ctrl again completes it anew
    assert events == ["down", "up", "down"]


# ---- SweepController ------------------------------------------------------

class Clock:
    def __init__(self, t: float = 100.0):
        self.t = t

    def __call__(self) -> float:
        return self.t

    def sleep(self, s: float) -> None:
        self.t += s


def _controller(*, fps=4.0, max_s=20.0, clock=None, on_frame=None, sleep=None, cursor=None):
    clock = clock or Clock()
    done: list[Sweep] = []
    frames = iter(range(10_000))
    cursors = iter([(100 + 10 * i, 200) for i in range(10_000)])
    c = SweepController(
        fps=fps,
        max_s=max_s,
        on_done=done.append,
        on_frame=on_frame,
        grab=lambda: np.full((2, 2, 3), next(frames) % 255, np.uint8),
        cursor=cursor or (lambda: next(cursors)),
        clock=clock,
        sleep=sleep or clock.sleep,
        spawn=lambda fn: fn(),  # synchronous: the test is the thread
    )
    return c, done, clock


def test_hold_mode_records_at_cadence_until_release():
    counts = []
    c, done, clock = _controller(on_frame=counts.append)
    # the fake sleep releases the chord after the third frame
    real_sleep = clock.sleep

    def sleep(s):
        real_sleep(s)
        if len(counts) == 3:
            c.hook_up()

    c._sleep = sleep
    c.hook_down()  # runs the whole sweep synchronously
    assert not c.running
    assert len(done) == 1
    s = done[0]
    assert s.mode == "hold"
    assert s.ended_by == "release"
    assert [f.t for f in s.frames] == [0.0, 0.25, 0.5]
    assert [f.cursor_xy for f in s.frames] == [(100, 200), (110, 200), (120, 200)]
    assert counts == [1, 2, 3]
    assert s.duration_s == 0.75


def test_cap_ends_a_sweep_nobody_released():
    c, done, _ = _controller(fps=2.0, max_s=1.0)
    c.hook_down()
    s = done[0]
    assert s.ended_by == "cap"
    assert len(s.frames) == 2  # t = 0, 0.5; the 1.0 tick is the cap
    assert s.duration_s == 1.0


def test_toggle_mode_when_only_the_registered_hotkey_delivers():
    clock = Clock()
    pressed_again = []

    c, done, _ = _controller(fps=4.0, clock=clock)
    real_sleep = clock.sleep

    def sleep(s):
        real_sleep(s)
        if len(done) == 0 and clock.t - 100.0 >= 1.0 and not pressed_again:
            pressed_again.append(1)
            c.registered_trigger()  # the second press, a second later

    c._sleep = sleep
    c.registered_trigger()
    s = done[0]
    assert s.mode == "toggle"
    assert s.ended_by == "toggle"
    assert len(s.frames) == 4  # 0, .25, .5, .75 — the stop lands before the 1.0 tick


def test_registered_then_hook_for_one_press_is_a_hold_sweep():
    # on a plain desktop both mechanisms see the press; the hook's
    # chord arrives within the same-press window and takes over
    clock = Clock()
    c, done, _ = _controller(clock=clock)
    real_sleep = clock.sleep
    step = []

    def sleep(s):
        real_sleep(s)
        step.append(1)
        if len(step) == 1:
            clock.t -= 0.2  # the hook reports 50 ms after the registered hotkey
            c.hook_down()
            clock.t += 0.2
        if len(step) == 2:
            c.registered_trigger()  # a stray re-fire must NOT end a hold sweep
        if len(step) == 3:
            c.hook_up()

    c._sleep = sleep
    c.registered_trigger()
    s = done[0]
    assert s.mode == "hold"
    assert s.ended_by == "release"
    assert len(s.frames) == 3


def test_a_second_hook_down_while_running_is_ignored():
    c, done, clock = _controller()
    real_sleep = clock.sleep

    def sleep(s):
        real_sleep(s)
        c.hook_down()  # key repeat leaking through, or a re-chord
        if clock.t - 100.0 >= 0.5:
            c.hook_up()

    c._sleep = sleep
    c.hook_down()
    assert len(done) == 1
    assert done[0].ended_by == "release"


def test_grab_failure_skips_the_frame_but_keeps_sweeping():
    c, done, clock = _controller()
    grabs = iter([None, np.zeros((2, 2, 3), np.uint8), np.zeros((2, 2, 3), np.uint8)])

    def grab():
        g = next(grabs)
        if g is None:
            raise RuntimeError("mss hiccup")
        return g

    c._grab = grab
    real_sleep = clock.sleep

    def sleep(s):
        real_sleep(s)
        if clock.t - 100.0 >= 0.75:
            c.hook_up()

    c._sleep = sleep
    c.hook_down()
    assert len(done[0].frames) == 2


# ---- start_sweep_listener ---------------------------------------------------

class _FakeWin:
    def __init__(self, ok):
        self._ok = ok
        self.calls = []

    def bind(self, mods, vk, on_trigger, hotkey_id=1):
        import threading

        self.calls.append((mods, vk, hotkey_id))
        self.registered = threading.Event()
        self.failed = threading.Event()
        (self.registered if self._ok else self.failed).set()
        return self


def test_listener_arms_both_with_its_own_hotkey_id(monkeypatch):
    fake = _FakeWin(True)
    hooks = []
    monkeypatch.setattr(sw, "_WinHotkeyListener", fake.bind)
    monkeypatch.setattr(sw, "_start_hold_hook", lambda hotkey, c: hooks.append(hotkey) or "hook")
    c, _, _ = _controller()
    listener = start_sweep_listener("<ctrl>+<alt>+b", c)
    assert listener.mechanisms == ("registered-hotkey", "keyboard-hook")
    assert fake.calls == [(0x2 | 0x1, ord("B"), 2)]  # id 2: beside the refinery chord's 1
    assert hooks == ["<ctrl>+<alt>+b"]


def test_listener_hook_alone_when_registration_fails(monkeypatch):
    fake = _FakeWin(False)
    monkeypatch.setattr(sw, "_WinHotkeyListener", fake.bind)
    monkeypatch.setattr(sw, "_start_hold_hook", lambda hotkey, c: "hook")
    c, _, _ = _controller()
    assert start_sweep_listener("<ctrl>+<alt>+b", c).mechanisms == ("keyboard-hook",)


def test_a_sweep_takes_no_frame_while_the_game_is_not_in_front():
    # F-37: the gated grab answers None for a frame not taken
    c, done, _ = _controller(fps=2.0, max_s=2.0)
    answers = iter([None, np.zeros((2, 2, 3), np.uint8), None, np.ones((2, 2, 3), np.uint8)])
    c._grab = lambda: next(answers)
    c.hook_down()
    assert [f.t for f in done[0].frames] == [0.5, 1.5]
