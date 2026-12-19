"""Dwell capture (042): one shot when the cursor stops, none while it
moves, jitter tolerated, re-armed only after a real move, grab
failures swallowed."""

from __future__ import annotations

import numpy as np

from bosun.capture.dwell import DwellSettings, DwellWatcher


class Clock:
    def __init__(self, t: float = 50.0):
        self.t = t

    def __call__(self) -> float:
        return self.t

    def sleep(self, s: float) -> None:
        self.t += s


def _watch(path, *, settings=None, grab=None, stop_log=None, miss=False, keys=None):
    """A watcher driven by a scripted cursor path (one entry per poll);
    the script's end stops the watcher. Synchronous spawn: the test is
    the thread."""
    # retries off unless a test turns them on: the base rules are one shot per stop
    settings = settings or DwellSettings(dwell_s=0.4, still_px=4, move_px=40, poll_hz=10.0,
                                         retries=0, snap_delay_s=0.0)
    clock = Clock()
    shots = []
    frames = iter(range(10_000))
    it = iter(path)
    w = None

    def cursor():
        for k, script in scripts.items():
            state[k] = next(script, False)
        try:
            return next(it)
        except StopIteration:
            w.stop()
            return (-1, -1)

    # keys: a list scripts the snapshot key; a dict scripts each key by name;
    # every scripted key advances once per poll (with the cursor), whether
    # or not the watcher happens to look at it
    scripts = {"lshift": iter(keys)} if isinstance(keys, list) else {
        k: iter(v) for k, v in (keys or {}).items()}
    state: dict[str, bool] = {}
    pages = []

    def on_shot(img, xy, t, stop):
        shots.append((xy, round(t, 2), stop if stop_log else int(img[0, 0, 0])))
        if miss:
            w.miss(stop)  # as the app does when the shot's read found no tooltip

    w = DwellWatcher(
        on_shot=on_shot,
        settings=settings,
        grab=grab or (lambda: np.full((2, 2, 3), next(frames), np.uint8)),
        cursor=cursor, clock=clock, sleep=clock.sleep, spawn=lambda fn: fn(),
        key_down=lambda name: state.get(name, False),
        on_page=lambda: pages.append(w.stop_no),
    )
    w.pages = pages
    w.start()
    return w, shots


def test_a_still_cursor_fires_once_after_the_dwell():
    # 10 Hz polls: still for 0.4 s = 4 polls after the anchor → one shot, then nothing
    w, shots = _watch([(500, 500)] * 12)
    assert shots == [((500, 500), 0.4, 0)]
    assert w.shots == 1


def test_jitter_does_not_reset_but_a_move_does():
    path = [(500, 500), (502, 501), (501, 503), (503, 500), (500, 502)]  # within 4 px
    w, shots = _watch(path + [(500, 500)] * 3)
    assert len(shots) == 1 and shots[0][0] == (500, 502)
    # a move > still_px after 0.3 s restarts the clock
    path = [(500, 500)] * 3 + [(520, 500)] * 3 + [(520, 500)] * 3
    w, shots = _watch(path)
    assert [s[0] for s in shots] == [(520, 500)]
    assert shots[0][1] == 0.7  # 0.3 s wasted + 0.4 s dwell


def test_rearm_needs_a_real_move_from_the_last_shot():
    still = [(500, 500)] * 6
    nudge = [(510, 500)] * 6  # 10 px: not a new tile
    far = [(900, 500)] * 6
    w, shots = _watch(still + nudge + far)
    assert [s[0] for s in shots] == [(500, 500), (900, 500)]


def test_moving_cursor_never_fires_and_offscreen_is_ignored():
    path = [(100 + 20 * i, 200) for i in range(20)]
    w, shots = _watch(path)
    assert shots == []
    path = [(-1, -1)] * 5 + [(300, 300)] * 6
    w, shots = _watch(path)
    assert [s[0] for s in shots] == [(300, 300)]


def test_grab_failure_is_swallowed_and_the_stop_fires_once():
    calls = {"n": 0}

    def grab():
        calls["n"] += 1
        raise RuntimeError("no screen")

    w, shots = _watch([(500, 500)] * 12, grab=grab)
    assert shots == [] and calls["n"] == 1 and w.shots == 0
    assert not w.running


RETRY = DwellSettings(dwell_s=0.4, still_px=4, move_px=40, poll_hz=10.0, retry_s=0.3, retries=2)


def test_a_stop_whose_shot_read_nothing_is_shot_again_while_the_cursor_stays():
    # every read misses: 0.4 s dwell, then at least 0.3 s after each miss,
    # two more times; all the same stop; then quiet — the miss drives it
    w, shots = _watch([(500, 500)] * 20, settings=RETRY, stop_log=True, miss=True)
    assert shots == [((500, 500), 0.4, 1), ((500, 500), 0.7, 1), ((500, 500), 1.0, 1)]
    # a real move opens stop 2 with a fresh dwell and its own retries
    w, shots = _watch([(500, 500)] * 6 + [(900, 500)] * 12, settings=RETRY, stop_log=True,
                      miss=True)
    assert [s[2] for s in shots] == [1, 2, 2, 2]
    assert shots[1][1] == 1.0  # 0.6 s at stop 1, then 0.4 s dwell


def test_a_shot_that_reads_is_never_retried_and_a_late_miss_is_ignored():
    w, shots = _watch([(500, 500)] * 20, settings=RETRY, stop_log=True)
    assert shots == [((500, 500), 0.4, 1)]  # no miss reported → no retry
    w, shots = _watch([(500, 500)] * 6 + [(900, 500)] * 12, settings=RETRY, stop_log=True)
    assert [s[2] for s in shots] == [1, 2]
    assert w.miss(1) is False  # a miss for an older stop never arms a retry


def test_the_snapshot_key_shoots_at_once_and_snap_mode_never_fires_by_itself():
    # the key goes down on the 2nd poll while the cursor is still moving: one shot
    path = [(100 + 20 * i, 200) for i in range(10)]
    keys = [False, True, True, False] + [False] * 10
    w, shots = _watch(path, stop_log=True, keys=keys)
    assert shots == [((120, 200), 0.1, 1)]
    # snap mode: the cursor rests for 2 s and nothing fires until the key
    snap = DwellSettings(dwell_s=0.4, still_px=4, move_px=40, poll_hz=10.0, retries=0, auto=False,
                         snap_delay_s=0.0)
    keys = [False] * 15 + [True, True, False, False]
    w, shots = _watch([(500, 500)] * 19, settings=snap, stop_log=True, keys=keys)
    assert shots == [((500, 500), 1.5, 1)]


def test_start_is_idempotent_while_running():
    w, _ = _watch([(500, 500)] * 3)
    assert not w.running  # the script ended and stopped it
    w._stop.clear()  # pretend it runs
    before = w._started_at
    w.start()
    assert w._started_at == before


def test_the_page_key_turns_the_page_and_rearms_the_dwell_in_place():
    # still at one spot: shot at 0.4; the page key at poll 8 (0.8 s) re-arms
    # the same spot → a fresh dwell fires at 1.2 as stop 2; on_page saw it
    keys = {"rshift": [False] * 8 + [True, True] + [False] * 20}
    w, shots = _watch([(500, 500)] * 20, stop_log=True, keys=keys)
    assert shots == [((500, 500), 0.4, 1), ((500, 500), 1.2, 2)]
    assert w.pages == [1]  # the flip came after stop 1
    # the window's button does the same through rearm()
    w, shots = _watch([(500, 500)] * 20, stop_log=True)
    assert shots == [((500, 500), 0.4, 1)]


def test_the_snapshot_key_waits_a_beat_and_ignores_the_windows_chord():
    # a 0.2 s delay: the key at poll 2 (0.1 s) grabs at 0.3 s, at the cursor THEN
    slow = DwellSettings(dwell_s=0.4, still_px=4, move_px=40, poll_hz=10.0, retries=0,
                         auto=False, snap_delay_s=0.2)
    path = [(100 + 20 * i, 200) for i in range(10)]
    w, shots = _watch(path, settings=slow, stop_log=True, keys=[False, True, False] + [False] * 9)
    assert shots == [((140, 200), 0.3, 1)]
    # Shift under the Windows key is the snipping tool: no shot
    keys = {"lshift": [False, True, True, False] + [False] * 9,
            "lwin": [False, True, True, True] + [False] * 9}
    w, shots = _watch(path, stop_log=True, keys=keys)
    assert shots == []


# ---- F-37: the game in front, and a session that ends itself -----------------

def _snap_watch(grab, keys, polls=12, **callbacks):
    snap = DwellSettings(dwell_s=0.4, still_px=4, move_px=40, poll_hz=10.0, retries=0,
                         auto=False, snap_delay_s=0.0)
    clock = Clock()
    shots = []
    script = iter(keys)
    it = iter([(500, 500)] * polls)
    state = {"down": False}
    w = None

    def cursor():
        state["down"] = next(script, False)
        try:
            return next(it)
        except StopIteration:
            w.stop()
            return (-1, -1)

    w = DwellWatcher(on_shot=lambda img, xy, t, stop: shots.append(stop), settings=snap,
                     grab=grab, cursor=cursor, clock=clock, sleep=clock.sleep,
                     spawn=lambda fn: fn(),
                     key_down=lambda name: name == "lshift" and state["down"], **callbacks)
    w.start()
    return w, shots


def test_a_tap_with_the_game_not_in_front_takes_nothing_and_says_so():
    # the gated grab answers None when another window is in front
    in_front = {"game": False}
    refused = []
    frame = np.zeros((2, 2, 3), np.uint8)
    keys = [False, True, False, False, True, False, False, True, False]

    def grab():
        return frame if in_front["game"] else None

    w, shots = _snap_watch(grab, keys, on_refused=lambda: refused.append("refused"))
    assert shots == [] and w.shots == 0 and w.stop_no == 0  # no stop was numbered
    assert len(refused) == 3  # each tap was answered
    in_front["game"] = True
    w, shots = _snap_watch(grab, keys, on_refused=lambda: refused.append("again"))
    assert shots == [1, 2, 3] and len(refused) == 3


def test_a_dwell_over_another_window_is_silent():
    # the cursor resting on a browser is no request: no shot, no buzz
    refused = []
    w, shots = _watch([(500, 500)] * 12, grab=lambda: None)
    w._on_refused = refused.append
    assert shots == [] and w.stop_no == 0 and refused == []


def test_an_idle_session_ends_by_itself():
    # 10 Hz polls, a 2 s limit: one shot at 0.4 s, then nothing — the
    # watcher stops at 2.4 s and says so, long before the script ends
    settings = DwellSettings(dwell_s=0.4, still_px=4, move_px=40, poll_hz=10.0, retries=0,
                             snap_delay_s=0.0, idle_s=2.0)
    clock = Clock()
    shots, idle = [], []
    w = DwellWatcher(on_shot=lambda img, xy, t, stop: shots.append(round(t, 2)),
                     settings=settings, grab=lambda: np.zeros((2, 2, 3), np.uint8),
                     cursor=lambda: (500, 500), clock=clock, sleep=clock.sleep,
                     spawn=lambda fn: fn(), key_down=lambda name: False,
                     on_idle=lambda: idle.append(round(clock.t - 50.0, 2)))
    w.start()
    assert shots == [0.4] and idle == [2.4] and not w.running
    # no shot at all: the limit runs from the session's start
    shots.clear()
    idle.clear()
    clock.t = 50.0
    w._grab = lambda: None
    w.start()
    assert shots == [] and idle == [2.0] and not w.running


def test_the_idle_limit_can_be_switched_off_and_defaults_to_five_minutes():
    assert DwellSettings().idle_s == 300.0
    never = DwellSettings(dwell_s=0.4, poll_hz=10.0, retries=0, idle_s=0.0)
    w, shots = _watch([(500, 500)] * 12000, settings=never)  # 20 minutes of polls
    assert len(shots) == 1 and not w.running  # ended by the script, not by the limit
