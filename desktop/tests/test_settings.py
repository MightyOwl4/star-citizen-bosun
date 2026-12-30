"""The settings dialog's contract (049), headless: which keys it owns,
what a save writes and leaves alone, what it refuses."""

from __future__ import annotations

import json

from bosun.config import (
    SETTINGS,
    apply_settings,
    env_overrides,
    load_config,
    read_settings,
    save_settings,
    settings_problems,
)


def defaults() -> dict:
    return dict(SETTINGS)


def test_startup_config_loads_and_defaults(tmp_path):
    p = tmp_path / "config.json"
    assert load_config(p).startup.command == ""
    p.write_text(json.dumps({"startup": {"command": "  ollama serve ", "wait_s": 90}}))
    cfg = load_config(p)
    assert cfg.startup.command == "ollama serve" and cfg.startup.wait_s == 90.0


def test_read_settings_fills_defaults_and_reads_the_file(tmp_path):
    p = tmp_path / "config.json"
    assert read_settings(p) == defaults()
    p.write_text(json.dumps({"hotkey": "<ctrl>+<alt>+q", "sweep": {"snap_key": None},
                             "helper": {"model": "mine"}}))
    got = read_settings(p)
    assert got[(None, "hotkey")] == "<ctrl>+<alt>+q"
    assert got[("sweep", "snap_key")] is None  # an explicit "none"
    assert got[("sweep", "page_key")] == "rshift"
    assert got[("helper", "model")] == "mine"


def test_read_settings_ignores_the_environment(tmp_path, monkeypatch):
    monkeypatch.setenv("BOSUN_HELPER_URL", "http://elsewhere:1")
    assert read_settings(tmp_path / "config.json")[("helper", "base_url")] \
        == SETTINGS[("helper", "base_url")]
    assert env_overrides() == {("helper", "base_url"): "BOSUN_HELPER_URL"}


def test_apply_writes_only_what_differs_and_keeps_the_rest():
    data = {
        "supabase_url": "https://x",
        "providers": [{"id": "a", "kind": "anthropic", "api_key": {"sealed": "…"}}],
        "sweep": {"dwell_s": 0.6, "mode": "dwell"},
        "helper": {"model": "old"},
    }
    values = defaults() | {
        ("startup", "command"): "ollama serve",
        ("sweep", "mode"): "snap",  # back to the default: removed
        ("helper", "model"): SETTINGS[("helper", "model")],  # default: removed
        ("sweep", "snap_key"): None,  # "none" differs from the default: written as null
    }
    out = apply_settings(data, values)
    assert out == {
        "supabase_url": "https://x",
        "providers": [{"id": "a", "kind": "anthropic", "api_key": {"sealed": "…"}}],
        "sweep": {"dwell_s": 0.6, "snap_key": None},  # fine-tuning kept
        "startup": {"command": "ollama serve"},
    }
    assert data["helper"] == {"model": "old"}  # the input is not mutated


def test_all_defaults_leave_an_empty_file_empty():
    assert apply_settings({}, defaults()) == {}


def test_save_round_trips_through_load(tmp_path):
    p = tmp_path / "sub" / "config.json"
    values = defaults() | {
        ("startup", "command"): "llama-server -m model.gguf",
        ("startup", "wait_s"): 120.0,
        ("helper", "enabled"): False,
        ("captures", "keep"): 50,
        ("sweep", "page_key"): None,
    }
    save_settings(values, p)
    cfg = load_config(p)
    assert cfg.startup.command == "llama-server -m model.gguf" and cfg.startup.wait_s == 120.0
    assert cfg.helper.enabled is False and cfg.captures_keep == 50 and cfg.page_key is None
    assert read_settings(p) == values


def test_defaults_are_fine():
    assert settings_problems(defaults()) == []


def test_problems_are_said_in_words():
    bad = defaults() | {
        (None, "hotkey"): "<ctrl>+<alt>+",
        ("sweep", "hotkey"): "",
        ("sweep", "mode"): "burst",
        ("ocr", "priority"): "realtime",
        ("sweep", "snap_key"): "enter",
        ("helper", "base_url"): "127.0.0.1:11434",
        ("helper", "model"): " ",
        ("helper", "timeout_s"): 0,
        ("captures", "keep"): -1,
    }
    text = "\n".join(settings_problems(bad))
    for needle in ("refinery hotkey", "box-scan chord", "scan mode", "OCR priority",
                   "snapshot key: enter", "http://", "model name is empty", "helper timeout",
                   "captures kept"):
        assert needle in text


def test_clashing_keys_are_refused():
    same = defaults() | {("sweep", "hotkey"): SETTINGS[(None, "hotkey")]}
    assert any("are the same" in p for p in settings_problems(same))
    keys = defaults() | {("sweep", "snap_key"): "lshift", ("sweep", "page_key"): "lshift"}
    assert any("snapshot key and the page key" in p for p in settings_problems(keys))
    none = defaults() | {("sweep", "snap_key"): None, ("sweep", "page_key"): None}
    assert settings_problems(none) == []


def test_the_captures_age_limit_is_a_setting(tmp_path):
    from bosun.config import SETTINGS

    key = ("captures", "max_age_days")
    assert SETTINGS[key] == 30
    p = tmp_path / "config.json"
    save_settings({key: 0}, p)  # "keep all": the limit switched off
    assert load_config(p).captures_max_age_days == 0 and read_settings(p)[key] == 0
    save_settings({key: 30}, p)  # the default is not pinned in the file
    assert "captures" not in json.loads(p.read_text())
    bad = dict(read_settings(p))
    bad[key] = -1
    assert any("age limit" in problem for problem in settings_problems(bad))


def test_every_problem_knows_its_tab():
    from bosun.config import SETTINGS_TABS, problem_tab

    bad = dict(SETTINGS) | {
        (None, "hotkey"): "", ("sweep", "hotkey"): "", ("sweep", "mode"): "burst",
        ("ocr", "priority"): "realtime", ("sweep", "snap_key"): "enter",
        ("sweep", "page_key"): "enter", ("helper", "base_url"): "x", ("helper", "model"): "",
        ("helper", "timeout_s"): 0, ("startup", "wait_s"): 0, ("captures", "keep"): -1,
        ("captures", "max_age_days"): -1, ("logbook", "game_log_path"): "Z:/no/such/Game.log",
    }
    problems = settings_problems(bad)
    assert len(problems) >= 12
    for p in problems:
        assert problem_tab(p) in SETTINGS_TABS, p
    assert problem_tab("could not write the file") is None
