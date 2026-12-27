import wave
from array import array

from bosun.ui.sounds import (
    RATE,
    AudioPrefs,
    ensure_wav,
    load_audio_prefs,
    play_sound,
    save_audio_prefs,
    stop_sound,
)


def _peak(path) -> int:
    with wave.open(str(path)) as f:
        samples = array("h")
        samples.frombytes(f.readframes(f.getnframes()))
    return max(abs(v) for v in samples)


def test_recipes_render_valid_audible_wavs(tmp_path):
    expected = {
        "scanning": (3.0, 5.0),
        "scanning_assisted": (3.0, 5.0),
        "ready": (0.5, 1.2),
        "pushed": (0.2, 0.6),
        "failed": (0.3, 0.7),
        "watch_hit": (2.2, 3.0),
    }
    for name, (lo, hi) in expected.items():
        path = ensure_wav(name, tmp_path)
        with wave.open(str(path)) as f:
            assert f.getframerate() == RATE
            assert f.getnchannels() == 1
            assert f.getsampwidth() == 2
            duration = f.getnframes() / RATE
            assert lo <= duration <= hi, (name, duration)
            samples = array("h")
            samples.frombytes(f.readframes(f.getnframes()))
        peak = max(abs(v) for v in samples)
        assert peak > 3000, (name, peak)  # audibly non-silent
        assert peak <= 32767  # never clips


def test_ensure_wav_renders_once(tmp_path):
    first = ensure_wav("ready", tmp_path)
    stamp = first.stat().st_mtime_ns
    again = ensure_wav("ready", tmp_path)
    assert again == first
    assert again.stat().st_mtime_ns == stamp


def test_play_sound_is_a_quiet_no_op_without_winsound(tmp_path):
    # the Linux test container has no winsound: no raise, no rendering
    assert play_sound("ready", tmp_path) is False
    assert list(tmp_path.iterdir()) == []


def test_volume_bakes_into_the_render(tmp_path):
    loud = _peak(ensure_wav("pushed", tmp_path, volume=100))
    quiet_path = ensure_wav("pushed", tmp_path, volume=30)
    assert 0.25 < _peak(quiet_path) / loud < 0.35
    # the louder variant was pruned — one file per cue
    assert [p.name for p in tmp_path.iterdir()] == [quiet_path.name]


def test_audio_prefs_roundtrip(tmp_path):
    path = tmp_path / "audio.json"
    save_audio_prefs(AudioPrefs(muted=True, volume=35), path)
    assert load_audio_prefs(path) == AudioPrefs(muted=True, volume=35)


def test_audio_prefs_survive_missing_and_corrupt(tmp_path):
    assert load_audio_prefs(tmp_path / "absent.json") == AudioPrefs()
    bad = tmp_path / "audio.json"
    bad.write_text("{not json", encoding="utf-8")
    assert load_audio_prefs(bad) == AudioPrefs()


def test_assisted_hum_is_the_hum_plus_an_audible_sweep(tmp_path):
    """Feature 041: same length as the plain hum (interchangeable in the
    cue sequence), audibly different (the sonar sweep), never clipping."""
    import math

    def samples(name):
        with wave.open(str(ensure_wav(name, tmp_path))) as f:
            arr = array("h")
            arr.frombytes(f.readframes(f.getnframes()))
        return arr

    plain, assisted = samples("scanning"), samples("scanning_assisted")
    assert len(plain) == len(assisted)
    diff = [a - b for a, b in zip(assisted, plain, strict=True)]
    rms_diff = math.sqrt(sum(d * d for d in diff) / len(diff))
    rms_plain = math.sqrt(sum(v * v for v in plain) / len(plain))
    assert rms_diff > 0.15 * rms_plain  # the sweep carries, it is not a whisper
    assert max(abs(v) for v in assisted) <= 32767


def test_scanning_hum_can_loop_until_the_next_cue(tmp_path, monkeypatch):
    # winsound is Windows-only; a stand-in records the flags so the
    # loop request is checkable in the container
    import sys
    import types

    calls = []
    fake = types.SimpleNamespace(
        SND_FILENAME=1, SND_ASYNC=2, SND_NODEFAULT=4, SND_LOOP=8, SND_PURGE=16,
        PlaySound=lambda path, flags: calls.append((path, flags)),
    )
    monkeypatch.setitem(sys.modules, "winsound", fake)
    assert play_sound("scanning_assisted", tmp_path, loop=True) is True
    assert play_sound("ready", tmp_path) is True
    assert calls[0][1] & 8, "the hum loops"
    assert not (calls[1][1] & 8), "the ping plays once and replaces the loop"
    stop_sound()
    assert calls[2] == (None, 16), "explicit stop purges whatever still plays"


def test_stop_sound_is_a_quiet_no_op_without_winsound():
    stop_sound()  # no raise in the container
