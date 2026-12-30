"""Synthesized audio cues — the ore-scanner language, homegrown.

The capture app can never take focus, so sound is the only channel
that reliably reaches a player who is in-game. The cues follow the
Star Citizen scanner arc the user already has in their ear: a working
hum while OCR grinds, a sharp radar ping when the confirm dialog is
ready, a rising confirmation when the push lands, a low descending
buzz when nothing did.

Everything but one cue (the UEX monitor's, a CC0 recording under
assets/sounds) is generated from code with the stdlib (no new
dependencies) into ~/.bosun/sounds/ on first use.
Playback goes through winsound on the Windows host and degrades to a
silent no-op anywhere else (tests run in a Linux container) — sound
must never break a capture.
"""

from __future__ import annotations

import json
import math
import random
import time
import wave
from array import array
from dataclasses import dataclass
from pathlib import Path

RATE = 22050
# bump when a recipe changes: stale cached files regenerate by name
VERSION = 3


def _fade(i: int, n: int, edge: int) -> float:
    """Linear fade-in/out envelope to kill clicks at clip edges."""
    return min(1.0, i / edge, (n - 1 - i) / edge)


def _scanning() -> list[float]:
    """Steady digital data-stream hum (~4 s) — OCR is grinding."""
    n = int(RATE * 4.0)
    rng = random.Random(7)
    ticks = sorted(rng.uniform(0.15, 3.8) for _ in range(26))
    out = []
    for i in range(n):
        t = i / RATE
        # two slightly detuned lows beat against each other
        v = 0.10 * math.sin(2 * math.pi * 138 * t)
        v += 0.07 * math.sin(2 * math.pi * 141 * t)
        # slow flutter reads as "machinery", not a flat drone
        v *= 0.75 + 0.25 * math.sin(2 * math.pi * 9 * t)
        # sparse high blips: the data stream
        for tick in ticks:
            dt = t - tick
            if 0 <= dt < 0.02:
                v += 0.06 * math.sin(2 * math.pi * 2100 * dt) * (1 - dt / 0.02)
        out.append(v * _fade(i, n, int(RATE * 0.25)))
    return out


def _ready() -> list[float]:
    """Sharp radar ping with a faint echo — scan ready for review."""
    n = int(RATE * 0.8)
    out = [0.0] * n

    def ping(start_s: float, gain: float) -> None:
        length = int(RATE * 0.30)
        offset = int(RATE * start_s)
        phase = 0.0
        for i in range(length):
            t = i / RATE
            # exponential downward sweep 1100 -> 650 Hz
            f = 650 + 450 * math.exp(-t * 9)
            phase += 2 * math.pi * f / RATE
            env = math.exp(-t * 11)
            j = offset + i
            if j < n:
                out[j] += gain * env * math.sin(phase)

    ping(0.0, 0.5)
    ping(0.28, 0.17)  # the echo sells "radar"
    return [v * _fade(i, n, int(RATE * 0.004)) for i, v in enumerate(out)]


def _pushed() -> list[float]:
    """Two rising tones — the ledger took the order."""
    notes = [(880.0, 0.10), (1318.5, 0.16)]
    gap = int(RATE * 0.03)
    out: list[float] = []
    for freq, dur in notes:
        m = int(RATE * dur)
        for i in range(m):
            t = i / RATE
            env = math.exp(-t * 6) * _fade(i, m, int(RATE * 0.004))
            out.append(0.38 * env * math.sin(2 * math.pi * freq * t))
        out.extend([0.0] * gap)
    return out


def _failed() -> list[float]:
    """Low descending buzz — nothing landed, look at the app."""
    n = int(RATE * 0.45)
    out = []
    phase = 0.0
    for i in range(n):
        t = i / RATE
        f = 320 - 300 * t
        phase += 2 * math.pi * f / RATE
        # sine + third harmonic ~ soft square: reads "denied", not alarm
        v = math.sin(phase) + 0.33 * math.sin(3 * phase)
        v *= 0.28 * (0.8 + 0.2 * math.sin(2 * math.pi * 30 * t))
        out.append(v * _fade(i, n, int(RATE * 0.01)))
    return out


def _scanning_assisted() -> list[float]:
    """The scanner hum with a slow sonar sweep riding on top — the
    vision helper is reading this capture too (feature 041). Absence
    of the sweep is the cue the user asked for: "I forgot to start the
    model" is audible before the dialog is up. Same length as the hum
    so the two are interchangeable in the sequence."""
    base = _scanning()
    n = len(base)
    period = 1.3
    sweep_len = 0.35
    edge = int(RATE * 0.25)
    out = []
    for i, v in enumerate(base):
        dt = (i / RATE) % period
        if dt < sweep_len:
            # soft sine gliding 520 -> 780 Hz under a bell envelope;
            # the layer shares the hum's edge fade so nothing clicks
            frac = dt / sweep_len
            f = 520 + 260 * frac
            env = math.sin(math.pi * frac) ** 2
            v += 0.055 * env * math.sin(2 * math.pi * f * dt) * _fade(i, n, edge)
        out.append(v)
    return out


def _shutter() -> list[float]:
    """A camera shutter, ka-chik, ~110 ms — the frame was taken (042
    dwell capture). Two filtered noise clicks, the second with a low
    thump: unmistakably mechanical, nothing like the ping or the buzz."""
    n = int(RATE * 0.11)
    rng = random.Random(3)
    noise = [rng.uniform(-1, 1) for _ in range(n)]
    # a one-pole low-pass so the clicks read "mechanism", not "static"
    lp = []
    acc = 0.0
    for v in noise:
        acc += 0.35 * (v - acc)
        lp.append(acc)
    out = []
    for i in range(n):
        t = i / RATE
        v = 0.0
        for start, length, amp in ((0.0, 0.022, 0.55), (0.048, 0.04, 0.4)):
            dt = t - start
            if 0 <= dt < length:
                v += amp * lp[i] * math.exp(-dt / (length * 0.35))
        dt = t - 0.048
        if dt >= 0:
            v += 0.22 * math.exp(-dt * 60) * math.sin(2 * math.pi * 170 * dt)
        out.append(v * _fade(i, n, int(RATE * 0.002)))
    return out


def asset_dir() -> Path:
    """Where the bundled sound files live, in dev and inside a
    PyInstaller bundle (the build adds desktop/assets as `assets`)."""
    import sys

    if getattr(sys, "frozen", False):
        return Path(getattr(sys, "_MEIPASS", ".")) / "assets" / "sounds"
    return Path(__file__).resolve().parents[3] / "assets" / "sounds"


def _watch_hit() -> list[float]:
    """Three quick retro chirps (~2.6 s) — a UEX watch found a listing
    (072). The notification itself is held back by Windows while a game
    fills the screen (Do not disturb); a sound is not. The owner chose
    it by ear over a synthesized bell (2026-12-27), so this is the one
    cue that is a recording and not a recipe: "Retro_UI_Click_42" by
    SignatureSoundsOrg, freesound.org/s/881010, CC0 — trimmed to its
    0.86 s of sound, mono at RATE, played three times back to back."""
    with wave.open(str(asset_dir() / "watch-hit.wav")) as f:
        if (f.getframerate(), f.getnchannels(), f.getsampwidth()) != (RATE, 1, 2):
            raise ValueError("watch-hit.wav must be mono 16-bit at RATE")
        frames = array("h")
        frames.frombytes(f.readframes(f.getnframes()))
    one = [v / 32767 for v in frames]
    return one * 3


RECIPES = {
    "scanning": _scanning,
    "scanning_assisted": _scanning_assisted,
    "ready": _ready,
    "pushed": _pushed,
    "failed": _failed,
    "shutter": _shutter,
    "watch_hit": _watch_hit,
}


# how long each short cue holds the one sound channel winsound has
# (a test keeps these in step with the recipes)
LENGTH_S = {"ready": 0.8, "pushed": 0.35, "failed": 0.45, "shutter": 0.11,
            "watch_hit": 2.6}


def cue_seconds(name: str) -> float:
    return LENGTH_S.get(name, 0.5)


class Hum:
    """A looping hum that shares the one sound channel with short cues
    (075: the vision helper reading ahead while the player collects).
    winsound plays one sound at a time, so every shutter and ping cuts
    the loop; the hum steps aside for a cue's length and comes back
    while it is still wanted. Pure: ``play`` starts the loop, ``stop``
    silences the channel, ``later(seconds)`` asks for ``wake`` to be
    called after that long."""

    def __init__(self, play, stop, later, clock=time.monotonic) -> None:
        self._play, self._stop, self._later, self._clock = play, stop, later, clock
        self.on = False
        self.playing = False
        self._quiet_until = 0.0

    def start(self) -> None:
        if not self.on:
            self.on = True
            self._go()

    def stop(self) -> None:
        """No longer wanted. A cue that holds the channel is left to end."""
        if self.on and self.playing:
            self._stop()
        self.on = self.playing = False

    def cut(self, seconds: float) -> None:
        """A cue of this length just took the channel."""
        self._quiet_until = max(self._quiet_until, self._clock() + seconds)
        self.playing = False
        if self.on:
            self._later(seconds)

    def taken(self) -> None:
        """Another loop took the channel; the next cue's end brings the hum back."""
        self.playing = False

    def wake(self) -> None:
        if self.on and not self.playing:
            self._go()

    def _go(self) -> None:
        wait = self._quiet_until - self._clock()
        if wait > 0:
            self._later(wait)
        else:
            self._play()
            self.playing = True


def default_sound_dir() -> Path:
    import os

    return Path(os.path.expanduser("~")) / ".bosun" / "sounds"


def ensure_wav(name: str, base: Path | None = None, volume: int = 100) -> Path:
    """Render the named cue to a cached wav, once per (VERSION, volume).
    winsound has no volume API, so loudness is baked in at render time;
    stale variants of the same cue are pruned best-effort."""
    volume = max(0, min(100, int(volume)))
    base = base or default_sound_dir()
    base.mkdir(parents=True, exist_ok=True)
    path = base / f"{name}.v{VERSION}.vol{volume:03d}.wav"
    if path.exists():
        return path
    gain = volume / 100
    samples = RECIPES[name]()
    frames = array("h", (int(max(-1.0, min(1.0, v * gain)) * 32767) for v in samples))
    with wave.open(str(path), "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(RATE)
        f.writeframes(frames.tobytes())
    for stale in base.glob(f"{name}.*.wav"):
        if stale != path:
            try:
                stale.unlink()  # may be mid-playback on Windows — skip
            except OSError:
                pass
    return path


def play_sound(name: str, base: Path | None = None, volume: int = 100, *,
               loop: bool = False) -> bool:
    """Fire-and-forget playback; True when a sound was actually played.
    ``loop`` repeats the cue until the next PlaySound replaces it: the
    hum must outlast a read whose length nobody knows up front (OCR +
    helper + tiebreaks ran 11 s on the first pilot capture against a
    4 s clip, and the silence read as a hang). Any failure is
    swallowed — audio is garnish, never a dependency."""
    try:
        import winsound  # Windows host only; absent in the test container
    except ImportError:
        return False
    try:
        path = ensure_wav(name, base, volume)
        flags = winsound.SND_FILENAME | winsound.SND_ASYNC | winsound.SND_NODEFAULT
        if loop:
            flags |= winsound.SND_LOOP
        winsound.PlaySound(str(path), flags)
        return True
    except Exception:
        return False


def stop_sound() -> None:
    """Silence whatever is playing — the explicit end of a looping hum,
    for a read that finished without its ping or buzz. No-op where
    there is no winsound."""
    try:
        import winsound
    except ImportError:
        return
    try:
        winsound.PlaySound(None, winsound.SND_PURGE)
    except Exception:
        pass


# ---- user prefs: mute + volume, persisted next to the wavs ------------

@dataclass(frozen=True)
class AudioPrefs:
    muted: bool = False
    # 0-100 against the v2 render levels; 35 is the field-calibrated
    # "not too loud, not quiet" (2026-07-24, over game audio)
    volume: int = 35


def audio_prefs_path() -> Path:
    import os

    return Path(os.path.expanduser("~")) / ".bosun" / "audio.json"


def load_audio_prefs(path: Path | None = None) -> AudioPrefs:
    """Missing or corrupt prefs mean defaults — never a startup crash."""
    path = path or audio_prefs_path()
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return AudioPrefs(
            muted=bool(data.get("muted", False)),
            volume=max(0, min(100, int(data.get("volume", 100)))),
        )
    except Exception:
        return AudioPrefs()


def save_audio_prefs(prefs: AudioPrefs, path: Path | None = None) -> None:
    path = path or audio_prefs_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps({"muted": prefs.muted, "volume": prefs.volume}),
        encoding="utf-8",
    )
