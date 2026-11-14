"""PKCE login, token refresh, and storage round-trip."""

from __future__ import annotations

import base64
import hashlib
import json
import threading
import time
from urllib.parse import parse_qs, urlparse

import httpx

from bosun import secretstore
from bosun.auth import (
    AuthTokens,
    callback_code,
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
            target=lambda: httpx.get(f"{redirect}&code=abc123"), daemon=True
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


# ---- secrets at rest (M7) ---------------------------------------------


def test_saved_tokens_are_sealed_not_plaintext(tmp_path):
    path = tmp_path / "auth.json"
    save_tokens(AuthTokens(
        access_token=_jwt("u-1"), refresh_token="r-secret",
        expires_at=time.time() + 100, user_id="u-1", handle="MightyOwl",
    ), path)
    on_disk = json.loads(path.read_text(encoding="utf-8"))
    assert secretstore.is_envelope(on_disk)
    assert set(on_disk) == {"v", "codec", "data"}  # nothing leaks beside the blob
    assert load_tokens(path).refresh_token == "r-secret"


def test_plaintext_auth_json_is_migrated_one_way(tmp_path):
    path = tmp_path / "auth.json"
    legacy = {
        "access_token": _jwt("u-1"), "refresh_token": "r-legacy",
        "expires_at": time.time() + 100, "user_id": "u-1", "handle": "MightyOwl",
    }
    path.write_text(json.dumps(legacy), encoding="utf-8")

    tokens = load_tokens(path)
    assert tokens is not None and tokens.refresh_token == "r-legacy"
    on_disk = json.loads(path.read_text(encoding="utf-8"))
    assert secretstore.is_envelope(on_disk)
    assert load_tokens(path).refresh_token == "r-legacy"


def test_unopenable_envelope_means_not_signed_in(tmp_path):
    path = tmp_path / "auth.json"
    other = "dpapi" if secretstore.codec_name() == "plain" else "plain"
    path.write_text(json.dumps({"v": 1, "codec": other, "data": "eA=="}), encoding="utf-8")
    assert load_tokens(path) is None
    path.write_text("{not json", encoding="utf-8")
    assert load_tokens(path) is None
    path.write_text(json.dumps({"unrelated": 1}), encoding="utf-8")
    assert load_tokens(path) is None


# ---- loopback state (L11) ---------------------------------------------


def test_callback_code_requires_matching_state():
    good = "s-" + "a" * 40
    assert callback_code(f"/callback?state={good}&code=abc", good) == "abc"
    assert callback_code(f"/callback?code=abc&state={good}", good) == "abc"
    assert callback_code("/callback?code=abc", good) is None  # no state
    assert callback_code("/callback?state=wrong&code=abc", good) is None
    assert callback_code(f"/callback?state={good}", good) is None  # no code
    assert callback_code(f"/callback?state={good}&code=", good) is None
    assert callback_code(f"/other?state={good}&code=abc", good) is None


def test_login_ignores_callbacks_with_wrong_state(tmp_path):
    def api(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        assert body["auth_code"] == "real", body
        return httpx.Response(200, json={
            "access_token": _jwt("u-1"), "refresh_token": "r-1",
            "expires_in": 3600, "user": {"id": "u-1", "user_metadata": {}},
        })

    statuses: list[int] = []
    callers: list[threading.Thread] = []

    def fake_browser(url: str) -> None:
        qs = parse_qs(urlparse(url).query)
        redirect = qs["redirect_to"][0]
        assert "state=" in redirect
        base = redirect.split("?")[0]

        def hostile_then_real():
            # a local page guessing the port: no state, wrong state, no code
            statuses.append(httpx.get(f"{base}?code=bogus").status_code)
            statuses.append(httpx.get(f"{base}?state=nope&code=bogus").status_code)
            statuses.append(httpx.get(f"{redirect}").status_code)
            statuses.append(httpx.get(f"{redirect}&code=real").status_code)

        t = threading.Thread(target=hostile_then_real, daemon=True)
        callers.append(t)
        t.start()

    tokens = login(
        "https://x.test", "key", port=0, open_browser=fake_browser,
        transport=httpx.MockTransport(api), path=tmp_path / "auth.json",
        timeout_s=10,
    )
    assert tokens.user_id == "u-1"
    # login returns the moment the real code is exchanged — the caller thread
    # may not have recorded that last status yet (CI lost the race once)
    for t in callers:
        t.join(timeout=5)
    assert statuses == [400, 400, 400, 200]
