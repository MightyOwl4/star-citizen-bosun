"""Hold-to-sweep capture (042): a short burst of frames while the sweep
chord is held, each frame paired with where the OS cursor was.

Still passive and external: the player's hand hovers the kiosk tiles,
the companion only watches the screen and asks Windows where the
cursor is (`GetCursorPos`, a read — nothing is sent to the game). The
burst is bounded by the chord's release and by `max_s` whatever
happens, and a frame is taken only while the game is the window in
front (`grab_game_screen`, F-37).

Two trigger mechanisms, as in `hotkey.py`, with one difference — a
sweep needs the RELEASE, which only the keyboard hook can see:

- **hold** mode: the pynput hook reports the chord going down and the
  first of its keys coming up. Press starts, release ends.
- **toggle** mode: when only RegisterHotKey delivers (the hook
  suppressed under the game's raw-input mode — the case `hotkey.py`
  documents), press starts and the next press ends; `max_s` ends it
  anyway. The controller reports which mode a sweep ran in so the
  status line can say so.

On an ordinary desktop both mechanisms see one press: the registered
hotkey may arrive first and open a toggle sweep, and the hook's chord
within the same debounce window upgrades it to hold mode.
"""

from __future__ import annotations

import threading
import time
from collections.abc import Callable, Hashable
from dataclasses import dataclass, field

import numpy as np

from bosun.capture.hotkey import _WinHotkeyListener, grab_game_screen, parse_win_hotkey

SAME_PRESS_WINDOW_S = 0.3  # registered hotkey and hook reporting one physical press


@dataclass(frozen=True)
class SweepFrame:
    img: np.ndarray
    cursor_xy: tuple[int, int]
    #: seconds since the sweep started
    t: float
    #: the warehouse page (042 T15): the player scrolls and flips; tiles
    #: of different pages are never the same tile
    page: int = 1


@dataclass
class Sweep:
    frames: list[SweepFrame] = field(default_factory=list)
    #: "hold" (press/release seen by the hook) or "toggle" (registered hotkey only)
    mode: str = "hold"
    #: "release" | "toggle" | "cap" | "stopped"
    ended_by: str = "stopped"
    duration_s: float = 0.0
    # What a collecting session already read (075): the final read takes
    # these and reads no shot a second time. None for a sweep nobody read
    # yet (hold mode, a fixture). By frame index; the values are the
    # pipeline's own (a TooltipRead or None for "no tooltip"; a frame's
    # grid words; the milliseconds a shot's read took).
    tooltip_reads: dict[int, object] | None = None
    grid_words: dict[int, list] | None = None
    read_ms: dict[int, int] | None = None
    # What the vision helper read ahead while collecting (075), by frame
    # index: the final read asks only for what is missing here. With
    # `helper_error` set the helper stopped answering during the session:
    # the final read asks for nothing more and OCR stands for the rest.
    helper_reads: dict[int, object] | None = None
    helper_ms: dict[int, int] | None = None
    helper_error: str = ""


SWEEP_INDEX = "frames.json"


def dump_sweep(sweep: Sweep, folder) -> None:
    """A sweep as a folder of frames plus `frames.json` (cursor and time
    per frame) — the fixture shape `bosun.extract --sweep` reads."""
    import json
    from pathlib import Path

    import cv2

    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    entries = []
    for i, fr in enumerate(sweep.frames):
        name = f"frame-{i:03d}.png"
        cv2.imwrite(str(folder / name), fr.img)
        entries.append({"file": name, "cursor": list(fr.cursor_xy), "t": round(fr.t, 3),
                        "page": fr.page})
    (folder / SWEEP_INDEX).write_text(json.dumps({
        "mode": sweep.mode, "ended_by": sweep.ended_by,
        "duration_s": round(sweep.duration_s, 3), "frames": entries,
    }, indent=1) + "\n", encoding="utf-8")


def load_sweep(folder) -> Sweep:
    """The inverse of `dump_sweep`; a frame whose image is unreadable is
    skipped."""
    import json
    from pathlib import Path

    import cv2

    folder = Path(folder)
    data = json.loads((folder / SWEEP_INDEX).read_text(encoding="utf-8"))
    frames = []
    for e in data.get("frames", []):
        img = cv2.imread(str(folder / e["file"]))
        if img is None:
            continue
        frames.append(SweepFrame(img, (int(e["cursor"][0]), int(e["cursor"][1])),
                                 float(e.get("t", 0.0)), int(e.get("page", 1))))
    return Sweep(frames=frames, mode=data.get("mode", "hold"),
                 ended_by=data.get("ended_by", "stopped"),
                 duration_s=float(data.get("duration_s", 0.0)))


def cursor_pos() -> tuple[int, int]:
    """The OS cursor in screen pixels (a passive read); (-1, -1) off Windows."""
    try:
        import ctypes
        from ctypes import wintypes

        pt = wintypes.POINT()
        if ctypes.windll.user32.GetCursorPos(ctypes.byref(pt)):
            return (int(pt.x), int(pt.y))
    except Exception:
        pass
    return (-1, -1)


class HoldTracker:
    """Chord press/release from a stream of key events (the pynput hook's
    `on_press`/`on_release`, keys canonicalised by the listener). Fires
    `on_down` once when every key of the chord is held — key repeat
    does not re-fire — and `on_up` once when the first of them lets go."""

    def __init__(
        self, chord: frozenset[Hashable], on_down: Callable[[], None], on_up: Callable[[], None]
    ):
        if not chord:
            raise ValueError("empty chord")
        self._chord = chord
        self._on_down = on_down
        self._on_up = on_up
        self._held: set[Hashable] = set()
        self._active = False

    def press(self, key: Hashable) -> None:
        if key not in self._chord:
            return
        self._held.add(key)
        if not self._active and self._held >= self._chord:
            self._active = True
            self._on_down()

    def release(self, key: Hashable) -> None:
        if key not in self._chord:
            return
        self._held.discard(key)
        if self._active:
            self._active = False
            self._on_up()


class SweepController:
    """Owns the frame thread and the start/stop rules for both trigger
    mechanisms. `grab`, `cursor`, `clock`, `sleep` and `spawn` are
    injectable so the cadence, the cap and the modes are testable
    without a screen, a keyboard or real time."""

    def __init__(
        self,
        *,
        fps: float,
        max_s: float,
        on_done: Callable[[Sweep], None],
        on_frame: Callable[[int], None] | None = None,
        grab: Callable[[], np.ndarray | None] = grab_game_screen,
        cursor: Callable[[], tuple[int, int]] = cursor_pos,
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], None] = time.sleep,
        spawn: Callable[[Callable[[], None]], None] | None = None,
    ):
        if fps <= 0:
            raise ValueError("sweep fps must be positive")
        self.period_s = 1.0 / fps
        self.max_s = max(0.5, max_s)
        self._on_done = on_done
        self._on_frame = on_frame
        self._grab = grab
        self._cursor = cursor
        self._clock = clock
        self._sleep = sleep
        self._spawn = spawn or self._thread
        self._lock = threading.RLock()  # the synchronous test spawn re-enters it
        self._sweep: Sweep | None = None
        self._started_at = 0.0
        self._stop = threading.Event()
        self._ended_by = "stopped"

    @staticmethod
    def _thread(fn: Callable[[], None]) -> None:
        threading.Thread(target=fn, daemon=True, name="bosun-sweep").start()

    # ---- state -------------------------------------------------------
    @property
    def running(self) -> bool:
        return self._sweep is not None

    @property
    def mode(self) -> str | None:
        return self._sweep.mode if self._sweep else None

    # ---- triggers ----------------------------------------------------
    def hook_down(self) -> None:
        """The hook saw the chord go down."""
        with self._lock:
            if self._sweep is None:
                self._begin("hold")
                return
            # the registered hotkey opened this sweep a moment ago for
            # the same press: the hook is alive, so the release will end it
            same_press = self._clock() - self._started_at < SAME_PRESS_WINDOW_S
            if self._sweep.mode == "toggle" and same_press:
                self._sweep.mode = "hold"

    def hook_up(self) -> None:
        """The hook saw a chord key come up."""
        with self._lock:
            if self._sweep is not None and self._sweep.mode == "hold":
                self._end("release")

    def registered_trigger(self) -> None:
        """WM_HOTKEY: press starts, press ends — unless the hook is
        running this sweep, in which case the release is the end."""
        with self._lock:
            if self._sweep is None:
                self._begin("toggle")
                return
            same_press = self._clock() - self._started_at < SAME_PRESS_WINDOW_S
            if self._sweep.mode == "toggle" and not same_press:
                self._end("toggle")

    def stop(self) -> None:
        with self._lock:
            if self._sweep is not None:
                self._end("stopped")

    # ---- internals (under the lock) ----------------------------------
    def _begin(self, mode: str) -> None:
        self._sweep = Sweep(mode=mode)
        self._started_at = self._clock()
        self._ended_by = "stopped"
        self._stop.clear()
        self._spawn(self._run)

    def _end(self, why: str) -> None:
        self._ended_by = why
        self._stop.set()

    def _run(self) -> None:
        sweep = self._sweep
        assert sweep is not None
        t0 = self._started_at
        while not self._stop.is_set():
            tick = self._clock()
            if tick - t0 >= self.max_s:
                with self._lock:
                    if not self._stop.is_set():
                        self._end("cap")
                break
            try:
                img = self._grab()
                xy = self._cursor()
            except Exception:
                img, xy = None, None
            if img is not None and xy is not None:
                sweep.frames.append(SweepFrame(img=img, cursor_xy=xy, t=tick - t0))
                if self._on_frame:
                    self._on_frame(len(sweep.frames))
            if self._stop.is_set():
                break
            self._sleep(max(0.0, self.period_s - (self._clock() - tick)))
        with self._lock:
            sweep.ended_by = self._ended_by
            sweep.duration_s = max(0.0, self._clock() - t0)
            self._sweep = None
        self._on_done(sweep)


class SweepListener:
    """Holds the live trigger mechanisms; `mechanisms` says what armed."""

    def __init__(self, mechanisms: tuple[str, ...], holds: tuple):
        self.mechanisms = mechanisms
        self._holds = holds


def _start_hold_hook(hotkey: str, controller: SweepController):
    from pynput import keyboard

    chord = frozenset(keyboard.HotKey.parse(hotkey))
    tracker = HoldTracker(chord, controller.hook_down, controller.hook_up)
    listener = keyboard.Listener(
        on_press=lambda k: tracker.press(listener.canonical(k)),
        on_release=lambda k: tracker.release(listener.canonical(k)),
    )
    listener.daemon = True
    listener.start()
    return listener


def start_sweep_listener(hotkey: str, controller: SweepController) -> SweepListener:
    """Arm the sweep chord: the hook for hold mode, RegisterHotKey (id 2,
    beside the refinery hotkey's 1) for the toggle fallback and the
    foreground-activation right the dialog needs."""
    try:
        mods, vk = parse_win_hotkey(hotkey)
    except ValueError:
        return SweepListener(("keyboard-hook",), (_start_hold_hook(hotkey, controller),))
    win = _WinHotkeyListener(mods, vk, controller.registered_trigger, hotkey_id=2)
    if win.registered.wait(1.0) and not win.failed.is_set():
        hook = _start_hold_hook(hotkey, controller)
        return SweepListener(("registered-hotkey", "keyboard-hook"), (win, hook))
    return SweepListener(("keyboard-hook",), (_start_hold_hook(hotkey, controller),))
