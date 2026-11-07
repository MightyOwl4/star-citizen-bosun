"""Secrets-at-rest envelope: round-trip, codec mismatch, corruption."""

from __future__ import annotations

import base64

from bosun import secretstore
from bosun.secretstore import (
    CODEC_DPAPI,
    CODEC_PLAIN,
    ENVELOPE_VERSION,
    is_envelope,
    open_envelope,
    open_text,
    seal,
    seal_text,
)


def test_seal_round_trip_under_this_platforms_codec():
    env = seal(b"refresh-token-bytes")
    assert env["v"] == ENVELOPE_VERSION
    assert env["codec"] == secretstore.codec_name()
    assert is_envelope(env)
    assert open_envelope(env) == b"refresh-token-bytes"


def test_seal_text_round_trip():
    env = seal_text("sk-ant-… ünïcode")
    assert open_text(env) == "sk-ant-… ünïcode"


def test_plain_codec_is_marked_not_hidden(monkeypatch):
    """Off-Windows the codec is an explicit no-op; it says so in the envelope."""
    monkeypatch.setattr(secretstore, "codec_name", lambda: CODEC_PLAIN)
    env = seal(b"abc")
    assert env["codec"] == CODEC_PLAIN
    assert base64.b64decode(env["data"]) == b"abc"
    assert open_envelope(env) == b"abc"


def test_codec_mismatch_reads_as_nothing(monkeypatch):
    """A dpapi blob opened where the codec is plain (or vice versa) → None."""
    other = CODEC_DPAPI if secretstore.codec_name() == CODEC_PLAIN else CODEC_PLAIN
    env = {"v": ENVELOPE_VERSION, "codec": other, "data": base64.b64encode(b"x").decode()}
    assert is_envelope(env)
    assert open_envelope(env) is None
    assert open_text(env) is None


def test_bad_shapes_are_not_envelopes_and_open_to_none():
    assert not is_envelope("plain-string")
    assert not is_envelope({"v": 2, "codec": "plain", "data": "eA=="})
    assert not is_envelope({"v": 1, "codec": "plain"})
    assert open_envelope("plain-string") is None
    assert open_envelope({"v": 1, "codec": secretstore.codec_name(), "data": "!!not b64"}) is None
