"""Synthesized audio cues — the ore-scanner language, homegrown.

The capture app can never take focus, so sound is the only channel
that reliably reaches a player who is in-game. The cues follow the
Star Citizen scanner arc the user already has in their ear: a working
hum while OCR grinds, a sharp radar ping when the confirm dialog is
ready, a rising confirmation when the push lands, a low descending
buzz when nothing did.

Everything is generated from code with the stdlib (no binary assets in
the repo, no new dependencies) into ~/.bosun/sounds/ on first use.
Playback goes through winsound on the Windows host and degrades to a
silent no-op anywhere else (tests run in a Linux container) — sound
must never break a capture.
"""

from __future__ import annotations

import json
import math
import random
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


def _bell() -> list[float]:
    """A ship's bell, struck twice (ding-ding, ~1.3 s) — a UEX watch
    found a listing (072). The notification itself is held back by
    Windows while a game fills the screen (Do not disturb); a sound is
    not. Inharmonic partials make it a bell, so it is told apart from
    every scan cue with the eyes on the game."""
    n = int(RATE * 1.3)
    out = [0.0] * n
    partials = ((1.0, 1.0, 3.2), (2.0, 0.45, 4.5), (2.76, 0.30, 6.0), (5.4, 0.14, 9.0))

    def strike(start_s: float, gain: float) -> None:
        offset = int(RATE * start_s)
        for i in range(n - offset):
            t = i / RATE
            v = sum(amp * math.exp(-t * decay) * math.sin(2 * math.pi * 784.0 * ratio * t)
                    for ratio, amp, decay in partials)
            # a few milliseconds of attack: struck, not clicked
            out[offset + i] += gain * min(1.0, t / 0.003) * v

    strike(0.0, 0.26)
    strike(0.30, 0.26)
    return [v * _fade(i, n, int(RATE * 0.02)) for i, v in enumerate(out)]


RECIPES = {
    "scanning": _scanning,
    "scanning_assisted": _scanning_assisted,
    "ready": _ready,
    "pushed": _pushed,
    "failed": _failed,
    "shutter": _shutter,
    "bell": _bell,
}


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
