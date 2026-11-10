"""config.json: api_key fields sealed at rest, plain keys migrated once."""

from __future__ import annotations

import json

from bosun import secretstore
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
