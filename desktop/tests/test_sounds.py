import wave
from array import array

from bosun.ui.sounds import RATE, ensure_wav, play_sound


def test_recipes_render_valid_audible_wavs(tmp_path):
    expected = {
        "scanning": (3.0, 5.0),
        "ready": (0.5, 1.2),
        "pushed": (0.2, 0.6),
        "failed": (0.3, 0.7),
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
