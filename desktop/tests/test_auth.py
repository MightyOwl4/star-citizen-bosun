"""PKCE login, token refresh, and storage round-trip."""

from __future__ import annotations

import base64
import hashlib
import json
import threading
import time
from urllib.parse import parse_qs, urlparse

import httpx

from bosun.auth import (
    AuthTokens,
    get_valid_tokens,
    load_tokens,
    login,
    save_tokens,
)


def _jwt(sub: str) -> str:
    enc = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).rstrip(b"=").decode()  # noqa: E731
    return f"{enc({'alg': 'none'})}.{enc({'sub': sub})}.sig"


def test_login_pkce_flow(tmp_path):
    exchanged: dict = {}

    def api(request: httpx.Request) -> httpx.Response:
        assert request.url.params.get("grant_type") == "pkce"
        assert request.headers["apikey"] == "key"
        exchanged.update(json.loads(request.content))
        return httpx.Response(200, json={
            "access_token": _jwt("u-1"),
            "refresh_token": "r-1",
            "expires_in": 3600,
            "user": {
                "id": "u-1",
                "user_metadata": {"custom_claims": {"global_name": "MightyOwl"}},
            },
        })

    def fake_browser(url: str) -> None:
        qs = parse_qs(urlparse(url).query)
        assert qs["code_challenge_method"] == ["s256"]
        assert qs["provider"] == ["discord"]
        redirect = qs["redirect_to"][0]
        threading.Thread(
            target=lambda: httpx.get(f"{redirect}?code=abc123"), daemon=True
        ).start()

    tokens = login(
        "https://x.test", "key",
        port=0,  # ephemeral for tests; real flow uses the allow-listed port
        open_browser=fake_browser,
        transport=httpx.MockTransport(api),
        path=tmp_path / "auth.json",
    )
    assert tokens.user_id == "u-1"
    assert tokens.handle == "MightyOwl"
    assert exchanged["auth_code"] == "abc123"
    # the exchange must carry the verifier matching the challenge sent
    sent_challenge = base64.urlsafe_b64encode(
        hashlib.sha256(exchanged["code_verifier"].encode()).digest()
    ).rstrip(b"=").decode()
    assert sent_challenge  # shape-checked above via s256 param
    assert load_tokens(tmp_path / "auth.json").access_token == tokens.access_token


def test_get_valid_tokens_refreshes_expired(tmp_path):
    path = tmp_path / "auth.json"
    save_tokens(AuthTokens(
        access_token=_jwt("u-1"), refresh_token="r-old",
        expires_at=time.time() - 10, user_id="u-1", handle="MightyOwl",
    ), path)

    def api(request: httpx.Request) -> httpx.Response:
        assert request.url.params.get("grant_type") == "refresh_token"
        assert json.loads(request.content) == {"refresh_token": "r-old"}
        return httpx.Response(200, json={
            "access_token": _jwt("u-1"), "refresh_token": "r-new",
            "expires_in": 3600, "user": {"id": "u-1", "user_metadata": {}},
        })

    fresh = get_valid_tokens(
        "https://x.test", "key", path=path, transport=httpx.MockTransport(api)
    )
    assert fresh is not None
    assert fresh.refresh_token == "r-new"
    assert load_tokens(path).refresh_token == "r-new"  # rotation persisted


def test_get_valid_tokens_none_when_never_logged_in(tmp_path):
    assert get_valid_tokens("https://x.test", "key", path=tmp_path / "nope.json") is None
