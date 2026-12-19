"""Dwell capture (042, revised after the first field test): one frame
per hovered box, taken when the cursor stops.

The hold-to-sweep burst had no feedback and too many frames. This
watcher polls the OS cursor (`GetCursorPos`, the same passive read
the sweep used) a few times a second; when the cursor has sat still
for `dwell_s` — long enough for the game to draw the tooltip — and
has moved since the last shot, it grabs ONE frame and hands it on.
Nothing is taken while the mouse travels, so there are no parasite
frames, and the shutter cue at the grab tells the player the box was
taken. Still passive and external: a screenshot of what is on screen,
anchored by where Windows says the cursor is.

F-37: a shot is taken only while the game is the window in front (the
default `grab` is `grab_game_screen`), and a session nobody feeds ends
by itself — `idle_s` after its last shot the watcher stops and says so
(`on_idle`), so a forgotten session does not go on grabbing on every
tap of the snapshot key.

`grab`, `cursor`, `clock`, `sleep` and `spawn` are injectable so the
rules test without a screen or real time.
"""

from __future__ import annotations

import threading
import time
from collections.abc import Callable
from dataclasses import dataclass

import numpy as np

from bosun.capture.hotkey import grab_game_screen
from bosun.capture.sweep import cursor_pos

# (frame, cursor, seconds since start, stop number): one stop is one rest of
# the cursor; its retries share the number
OnShot = Callable[[np.ndarray, tuple[int, int], float, int], None]


@dataclass(frozen=True)
class DwellSettings:
    dwell_s: float = 0.4  # still this long → the tooltip is up
    still_px: int = 4  # hand jitter below this is "still"
    move_px: int = 40  # the cursor must travel this far from the last shot to re-arm
    poll_hz: float = 20.0
    # the second field test (2026-11-13): the game often draws the tooltip
    # later than the dwell, so a stop whose shot READ nothing (`miss`) is
    # shot again while the cursor stays put, up to `retries` more times,
    # at least `retry_s` after the previous shot. Feedback-driven, not
    # timed: a timed repeater kept firing while the first read was still
    # in flight and piled frames on one tile (third test, 2026-11-14).
    retry_s: float = 0.35
    retries: int = 4
    # the snapshot key: pressed while collecting, it takes a shot at once
    # wherever the cursor is (a plain key-state poll, as the cursor is);
    # `auto` off makes the key the only trigger ("snap" mode)
    snap_key: str | None = "lshift"
    auto: bool = True
    # the tooltip's chips fade in after its panel (field, 2026-11-14: the
    # quality chip missing from a shot, there a second later): the grab
    # waits this long after the key goes down
    snap_delay_s: float = 0.2
    # the page key (042 T15): the player scrolled the warehouse — the
    # collection turns a page and the dwell re-arms where the cursor is
    page_key: str | None = "rshift"
    # a session with no shot (and no page turned) for this long ends by
    # itself; 0 = never
    idle_s: float = 300.0


# Win32 virtual-key codes for the keys the snapshot key may be
VK = {"lshift": 0xA0, "rshift": 0xA1, "lctrl": 0xA2, "rctrl": 0xA3, "lalt": 0xA4,
      "ralt": 0xA5, "space": 0x20, "capslock": 0x14, "tab": 0x09,
      "lwin": 0x5B, "rwin": 0x5C}


def key_down(name: str) -> bool:
    """Whether the named key is down right now (GetAsyncKeyState: the
    same passive state read as the cursor position; no hook, no input)."""
    vk = VK.get(name)
    if vk is None:
        return False
    try:
        import ctypes

        return bool(ctypes.windll.user32.GetAsyncKeyState(vk) & 0x8000)
    except Exception:
        return False


def _dist(a: tuple[int, int], b: tuple[int, int]) -> float:
    return ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** 0.5


class DwellWatcher:
    def __init__(
        self,
        *,
        on_shot: OnShot,
        settings: DwellSettings | None = None,
        grab: Callable[[], np.ndarray | None] = grab_game_screen,
        cursor: Callable[[], tuple[int, int]] = cursor_pos,
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], None] = time.sleep,
        spawn: Callable[[Callable[[], None]], None] | None = None,
        key_down: Callable[[str], bool] = key_down,
        on_page: Callable[[], None] | None = None,
        on_refused: Callable[[], None] | None = None,
        on_idle: Callable[[], None] | None = None,
    ):
        self._on_shot = on_shot
        self.settings = settings or DwellSettings()
        self._grab = grab
        self._cursor = cursor
        self._clock = clock
        self._sleep = sleep
        self._spawn = spawn or self._thread
        self._key_down = key_down
        self._on_page = on_page
        # the snapshot key was tapped and nothing was taken (the game is
        # not the window in front): the caller says so, the player asked
        self._on_refused = on_refused
        self._on_idle = on_idle  # the session ended itself for want of shots
        self._active_t = 0.0  # when the session last took a shot or turned a page
        self._rearm = False
        self._stop = threading.Event()
        self._stop.set()
        self._started_at = 0.0
        self.shots = 0
        self.stop_no = 0  # the current stop's number (1-based; 0 = none yet)
        self._missed = 0  # the stop number whose last shot read nothing (retry wanted)
        self._tries = 0  # shots taken at the current stop
        self._last_try_t = 0.0

    @staticmethod
    def _thread(fn: Callable[[], None]) -> None:
        threading.Thread(target=fn, daemon=True, name="bosun-dwell").start()

    @property
    def running(self) -> bool:
        return not self._stop.is_set()

    def start(self) -> None:
        if self.running:
            return
        self._stop.clear()
        self._started_at = self._active_t = self._clock()
        self.shots = 0
        self._spawn(self._run)

    def stop(self) -> None:
        self._stop.set()

    def rearm(self) -> None:
        """Forget the last shot and the rest: the next dwell fires even
        where the cursor already is (after a page flip from the window)."""
        self._rearm = True

    def miss(self, stop_no: int) -> bool:
        """A shot of stop `stop_no` read nothing. Returns whether the
        watcher will try that stop again (it is still the current stop
        and has retries left); the caller cues the failure only when not."""
        if stop_no != self.stop_no or self._tries > self.settings.retries:
            return False
        self._missed = stop_no
        return True

    def _run(self) -> None:
        s = self.settings
        period = 1.0 / max(1.0, s.poll_hz)
        anchor: tuple[int, int] | None = None
        anchor_t = 0.0
        last_shot: tuple[int, int] | None = None
        key_was_down = False
        page_was_down = False
        while not self._stop.is_set():
            now = self._clock()
            if s.idle_s > 0 and now - self._active_t >= s.idle_s:
                self._stop.set()
                if self._on_idle is not None:
                    self._on_idle()
                break
            xy = self._cursor()
            snap = bool(s.snap_key) and self._key_down(s.snap_key)
            # Win+Shift+S is the snipping tool, not a snapshot: a chord with
            # the Windows key never counts
            pressed = (snap and not key_was_down
                       and not (self._key_down("lwin") or self._key_down("rwin")))
            key_was_down = snap
            page = bool(s.page_key) and self._key_down(s.page_key)
            if page and not page_was_down:
                self._rearm = True
                self._active_t = now
                if self._on_page is not None:
                    self._on_page()
            page_was_down = page
            if self._rearm:
                self._rearm = False
                anchor, last_shot, self._tries = None, None, 0
            if xy == (-1, -1):
                self._sleep(period)
                continue
            if pressed:  # the snapshot key: now, wherever the cursor is
                if s.snap_delay_s > 0:
                    self._sleep(s.snap_delay_s)
                    now = self._clock()
                    later = self._cursor()  # where the cursor is at the grab
                    if later != (-1, -1):
                        xy = later
                anchor, anchor_t = xy, now
                self._open_stop(xy, now, asked=True)
                last_shot = xy
            elif anchor is None or _dist(xy, anchor) > s.still_px:
                anchor, anchor_t, self._tries = xy, now, 0
            elif self._tries == 0:
                if (s.auto and now - anchor_t >= s.dwell_s
                        and (last_shot is None or _dist(xy, last_shot) >= s.move_px)):
                    self._open_stop(xy, now)
                    last_shot = xy
            elif (self._missed == self.stop_no and self._tries <= s.retries
                  and now - self._last_try_t >= s.retry_s):
                self._missed = 0
                self._tries += 1
                self._last_try_t = now
                self._shoot(xy, now)
            if self._stop.is_set():
                break
            self._sleep(period)

    def _open_stop(self, xy: tuple[int, int], now: float, *, asked: bool = False) -> None:
        self._tries = 1  # one stop, whatever the grab does
        self._missed = 0
        self._last_try_t = now
        self.stop_no += 1
        if not self._shoot(xy, now):
            # nothing was taken — the game is not the window in front, or
            # the grab failed: no stop to number, and a tap is answered
            self.stop_no -= 1
            if asked and self._on_refused is not None:
                self._on_refused()

    def _shoot(self, xy: tuple[int, int], now: float) -> bool:
        try:
            img = self._grab()
        except Exception:
            img = None
        if img is None:
            return False
        self.shots += 1
        self._active_t = now
        self._on_shot(img, xy, now - self._started_at, self.stop_no)
        return True
