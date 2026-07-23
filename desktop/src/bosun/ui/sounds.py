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

import math
import random
import wave
from array import array
from pathlib import Path

RATE = 22050
# bump when a recipe changes: stale cached files regenerate by name
VERSION = 1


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
        v = 0.16 * math.sin(2 * math.pi * 138 * t)
        v += 0.12 * math.sin(2 * math.pi * 141 * t)
        # slow flutter reads as "machinery", not a flat drone
        v *= 0.75 + 0.25 * math.sin(2 * math.pi * 9 * t)
        # sparse high blips: the data stream
        for tick in ticks:
            dt = t - tick
            if 0 <= dt < 0.02:
                v += 0.10 * math.sin(2 * math.pi * 2100 * dt) * (1 - dt / 0.02)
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
            # exponential downward sweep 1650 -> 950 Hz
            f = 950 + 700 * math.exp(-t * 9)
            phase += 2 * math.pi * f / RATE
            env = math.exp(-t * 11)
            j = offset + i
            if j < n:
                out[j] += gain * env * math.sin(phase)

    ping(0.0, 0.85)
    ping(0.28, 0.28)  # the echo sells "radar"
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
            out.append(0.6 * env * math.sin(2 * math.pi * freq * t))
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
        v *= 0.45 * (0.8 + 0.2 * math.sin(2 * math.pi * 30 * t))
        out.append(v * _fade(i, n, int(RATE * 0.01)))
    return out


RECIPES = {
    "scanning": _scanning,
    "ready": _ready,
    "pushed": _pushed,
    "failed": _failed,
}


def default_sound_dir() -> Path:
    import os

    return Path(os.path.expanduser("~")) / ".bosun" / "sounds"


def ensure_wav(name: str, base: Path | None = None) -> Path:
    """Render the named cue to a cached wav, once per VERSION."""
    base = base or default_sound_dir()
    base.mkdir(parents=True, exist_ok=True)
    path = base / f"{name}.v{VERSION}.wav"
    if path.exists():
        return path
    samples = RECIPES[name]()
    frames = array("h", (int(max(-1.0, min(1.0, v)) * 32767) for v in samples))
    with wave.open(str(path), "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(RATE)
        f.writeframes(frames.tobytes())
    return path


def play_sound(name: str, base: Path | None = None) -> bool:
    """Fire-and-forget playback; True when a sound was actually played.
    Any failure is swallowed — audio is garnish, never a dependency."""
    try:
        import winsound  # Windows host only; absent in the test container
    except ImportError:
        return False
    try:
        path = ensure_wav(name, base)
        winsound.PlaySound(
            str(path),
            winsound.SND_FILENAME | winsound.SND_ASYNC | winsound.SND_NODEFAULT,
        )
        return True
    except Exception:
        return False
