"""config.json: api_key fields sealed at rest, plain keys migrated once."""

from __future__ import annotations

import json

from bosun import _defaults, secretstore
from bosun.config import load_config


def _write(path, providers):
    path.write_text(json.dumps({
        "supabase_url": "https://x.test",
        "hotkey": "<ctrl>+<alt>+q",
        "providers": providers,
    }, indent=2), encoding="utf-8")


def test_plain_api_key_is_read_then_sealed_in_place(tmp_path):
    path = tmp_path / "config.json"
    _write(path, [
        {"id": "claude", "kind": "anthropic", "model": "m", "api_key": "sk-plain"},
        {"id": "local", "kind": "openai-compatible", "model": "m2", "api_key": ""},
    ])

    cfg = load_config(path)
    assert cfg.providers[0].api_key == "sk-plain"
    assert cfg.providers[1].api_key == ""
    assert cfg.hotkey == "<ctrl>+<alt>+q"  # the rest of the file still read

    on_disk = json.loads(path.read_text(encoding="utf-8"))
    sealed = on_disk["providers"][0]["api_key"]
    assert secretstore.is_envelope(sealed)
    assert sealed["codec"] == secretstore.codec_name()
    assert "sk-plain" not in path.read_text(encoding="utf-8").replace(sealed["data"], "")
    assert on_disk["providers"][1]["api_key"] == ""  # empty stays empty
    assert on_disk["hotkey"] == "<ctrl>+<alt>+q"  # non-secret fields untouched
    assert on_disk["providers"][0]["model"] == "m"


def test_sealed_api_key_reads_back_without_rewriting(tmp_path):
    path = tmp_path / "config.json"
    _write(path, [
        {"id": "claude", "kind": "anthropic", "model": "m",
         "api_key": secretstore.seal_text("sk-sealed")},
    ])
    before = path.read_text(encoding="utf-8")
    cfg = load_config(path)
    assert cfg.providers[0].api_key == "sk-sealed"
    assert path.read_text(encoding="utf-8") == before


def test_unopenable_envelope_reads_as_empty_key(tmp_path):
    path = tmp_path / "config.json"
    other = "dpapi" if secretstore.codec_name() == "plain" else "plain"
    _write(path, [
        {"id": "claude", "kind": "anthropic", "model": "m",
         "api_key": {"v": 1, "codec": other, "data": "eA=="}},
    ])
    cfg = load_config(path)  # must not raise
    assert cfg.providers[0].api_key == ""


def test_missing_config_file_is_defaults(tmp_path):
    cfg = load_config(tmp_path / "nope.json")
    assert cfg.providers == ()
    assert cfg.extractor == "local-ocr"


def test_helper_and_captures_defaults(tmp_path):
    path = tmp_path / "config.json"
    _write(path, [])
    cfg = load_config(path)
    assert cfg.helper.enabled is True
    assert cfg.helper.base_url == "http://127.0.0.1:11434"
    assert cfg.helper.model == "qwen3-vl:8b-instruct"
    assert cfg.helper.timeout_s == 30.0
    assert cfg.captures_keep == 200


def test_helper_and_captures_from_file_and_env(tmp_path, monkeypatch):
    path = tmp_path / "config.json"
    path.write_text(json.dumps({
        "helper": {"enabled": False, "base_url": "http://gpu-box:11434",
                   "model": "qwen3-vl:4b", "timeout_s": 12},
        "captures": {"keep": 50},
    }), encoding="utf-8")
    cfg = load_config(path)
    assert cfg.helper.enabled is False
    assert cfg.helper.base_url == "http://gpu-box:11434"
    assert cfg.helper.model == "qwen3-vl:4b"
    assert cfg.helper.timeout_s == 12.0
    assert cfg.captures_keep == 50

    monkeypatch.setenv("BOSUN_HELPER", "1")
    monkeypatch.setenv("BOSUN_HELPER_URL", "http://localhost:8080")
    monkeypatch.setenv("BOSUN_HELPER_MODEL", "minicpm-v")
    cfg = load_config(path)
    assert cfg.helper.enabled is True  # env wins over file
    assert cfg.helper.base_url == "http://localhost:8080"
    assert cfg.helper.model == "minicpm-v"

    monkeypatch.setenv("BOSUN_HELPER", "0")
    assert load_config(path).helper.enabled is False


def test_sweep_settings_default_and_read_from_the_sweep_block(tmp_path):
    path = tmp_path / "config.json"
    _write(path, [])
    cfg = load_config(path)
    # Ctrl+Alt+Z: a left-hand chord (owner, after the first field test)
    assert (cfg.sweep_hotkey, cfg.sweep_fps, cfg.sweep_max_s) == ("<ctrl>+<alt>+z", 4.0, 20.0)
    assert cfg.sweep_mode == "snap"  # the owner's pick after the third field test
    assert (cfg.dwell_s, cfg.dwell_still_px, cfg.dwell_move_px) == (0.4, 4, 40)
    assert (cfg.dwell_retry_s, cfg.dwell_retries) == (0.35, 4)
    assert cfg.snap_key == "lshift" and cfg.page_key == "rshift"
    assert cfg.snap_delay_s == 0.2
    assert cfg.captures_evidence is False

    data = json.loads(path.read_text(encoding="utf-8"))
    data["sweep"] = {"hotkey": "<ctrl>+<shift>+b", "fps": 6, "max_s": 0.1, "mode": "hold",
                     "dwell_s": 0.01, "still_px": 6, "move_px": 80, "retry_s": 0.5,
                     "retries": -1, "snap_key": "LCtrl", "page_key": ""}
    path.write_text(json.dumps(data), encoding="utf-8")
    cfg = load_config(path)
    assert cfg.sweep_hotkey == "<ctrl>+<shift>+b"
    assert cfg.sweep_fps == 6.0
    assert cfg.sweep_max_s == 0.5  # floor: a cap under half a second captures nothing
    assert cfg.sweep_mode == "hold"
    assert (cfg.dwell_s, cfg.dwell_still_px, cfg.dwell_move_px) == (0.1, 6, 80)
    assert (cfg.dwell_retry_s, cfg.dwell_retries) == (0.5, 0)
    assert cfg.snap_key == "lctrl" and cfg.page_key is None
    data["sweep"]["snap_key"] = None  # no snapshot key at all
    data["sweep"]["mode"] = "snap"
    path.write_text(json.dumps(data), encoding="utf-8")
    cfg = load_config(path)
    assert cfg.snap_key is None and cfg.sweep_mode == "snap"
    assert cfg.hotkey == "<ctrl>+<alt>+q"  # the refinery chord is untouched
    data["sweep"]["mode"] = "sideways"  # an unknown mode falls back to the default
    path.write_text(json.dumps(data), encoding="utf-8")
    assert load_config(path).sweep_mode == "snap"


def test_ocr_priority_defaults_to_normal_and_reads_from_the_ocr_block(tmp_path):
    path = tmp_path / "config.json"
    _write(path, [])
    assert load_config(path).ocr_priority == "normal"
    data = json.loads(path.read_text(encoding="utf-8"))
    for written, held in (("high", "high"), ("low", "low"), ("realtime", "normal"), (3, "normal")):
        data["ocr"] = {"priority": written}
        path.write_text(json.dumps(data), encoding="utf-8")
        assert load_config(path).ocr_priority == held


def test_server_defaults_env_over_file_over_build(tmp_path, monkeypatch):
    """A release build carries the catalog URL + anon key; config.json
    overrides it, the environment overrides both. A fresh machine with
    no config.json must still have a server (the 2026-11-20 silent exit)."""
    monkeypatch.setattr(_defaults, "SUPABASE_URL", "https://built.test")
    monkeypatch.setattr(_defaults, "SUPABASE_KEY", "anon-built")
    monkeypatch.delenv("BOSUN_SUPABASE_URL", raising=False)
    monkeypatch.delenv("BOSUN_SUPABASE_KEY", raising=False)
    path = tmp_path / "config.json"
    cfg = load_config(path)  # no file at all
    assert (cfg.supabase_url, cfg.supabase_key) == ("https://built.test", "anon-built")
    path.write_text(json.dumps({"supabase_url": "https://file.test"}), encoding="utf-8")
    cfg = load_config(path)  # the file wins where it speaks, the build fills the rest
    assert (cfg.supabase_url, cfg.supabase_key) == ("https://file.test", "anon-built")
    monkeypatch.setenv("BOSUN_SUPABASE_URL", "https://env.test")
    assert load_config(path).supabase_url == "https://env.test"
    # the checked-in defaults are empty: a dev run reads the file
    monkeypatch.undo()
    assert _defaults.SUPABASE_URL == "" and _defaults.SUPABASE_KEY == ""


def test_capture_age_and_collecting_idle_limits(tmp_path):
    # F-37: both have a limit by default and can be switched off with 0
    path = tmp_path / "config.json"
    cfg = load_config(path)
    assert cfg.captures_max_age_days == 30 and cfg.sweep_idle_s == 300.0
    path.write_text(json.dumps({"captures": {"max_age_days": 0}, "sweep": {"idle_s": 0}}))
    cfg = load_config(path)
    assert cfg.captures_max_age_days == 0 and cfg.sweep_idle_s == 0.0
    path.write_text(json.dumps({"captures": {"max_age_days": -5}, "sweep": {"idle_s": -1}}))
    cfg = load_config(path)
    assert cfg.captures_max_age_days == 0 and cfg.sweep_idle_s == 0.0


def test_event_overlay_is_off_until_the_setting_turns_it_on(tmp_path):
    from bosun.config import apply_settings, read_settings

    path = tmp_path / "config.json"
    _write(path, [])
    assert load_config(path).overlay_enabled is False
    assert read_settings(path)[("overlay", "enabled")] is False

    data = apply_settings(json.loads(path.read_text(encoding="utf-8")),
                          {("overlay", "enabled"): True})
    assert data["overlay"] == {"enabled": True}
    path.write_text(json.dumps(data), encoding="utf-8")
    assert load_config(path).overlay_enabled is True
    # back to the default: the key leaves the file instead of being pinned
    assert "overlay" not in apply_settings(data, {("overlay", "enabled"): False})


def test_uex_monitor_is_off_until_switched_on_and_its_quiet_period_is_bounded(tmp_path):
    from bosun.config import apply_settings, read_settings

    path = tmp_path / "config.json"
    _write(path, [])
    cfg = load_config(path)
    assert cfg.uex_monitor.enabled is False and cfg.uex_monitor.quiet_min == 5
    assert cfg.uex_monitor.sound is True  # the sound comes with the notification
    assert read_settings(path)[("uex_monitor", "enabled")] is False

    data = apply_settings(json.loads(path.read_text(encoding="utf-8")),
                          {("uex_monitor", "enabled"): True, ("uex_monitor", "quiet_min"): 15})
    assert data["uex_monitor"] == {"enabled": True, "quiet_min": 15}
    path.write_text(json.dumps(data), encoding="utf-8")
    cfg = load_config(path)
    assert cfg.uex_monitor.enabled is True and cfg.uex_monitor.quiet_min == 15
    # back to the defaults: the section leaves the file
    assert "uex_monitor" not in apply_settings(
        data, {("uex_monitor", "enabled"): False, ("uex_monitor", "quiet_min"): 5})
    # a hand-edited file with nonsense falls back instead of failing the start
    nonsense = (({"quiet_min": "soon"}, 5), ({"quiet_min": -3}, 0), ({"quiet_min": 9999}, 120))
    for raw, want in nonsense:
        path.write_text(json.dumps({**data, "uex_monitor": raw}), encoding="utf-8")
        assert load_config(path).uex_monitor.quiet_min == want
    path.write_text(json.dumps({**data, "uex_monitor": "yes"}), encoding="utf-8")
    assert load_config(path).uex_monitor.enabled is False
    # the sound can be switched off on its own, and only then is it written down
    silent = apply_settings({}, {("uex_monitor", "enabled"): True, ("uex_monitor", "sound"): False})
    assert silent["uex_monitor"] == {"enabled": True, "sound": False}
    path.write_text(json.dumps({**data, **silent}), encoding="utf-8")
    assert load_config(path).uex_monitor.sound is False


def test_reading_ahead_is_on_unless_switched_off(tmp_path):
    path = tmp_path / "config.json"
    assert load_config(path).read_ahead is True
    path.write_text(json.dumps({"sweep": {"read_ahead": False}}))
    assert load_config(path).read_ahead is False
