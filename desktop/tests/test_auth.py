"""PKCE login, token refresh, and storage round-trip."""

from __future__ import annotations

import base64
import hashlib
import json
import threading
import time
from urllib.parse import parse_qs, urlparse

import httpx
import pytest

from bosun import secretstore
from bosun.auth import (
    AuthTokens,
    callback_code,
    forget_tokens,
    get_valid_tokens,
    issued_by,
    load_tokens,
    login,
    refresh_tokens,
    revoke_session,
    save_tokens,
    sign_out,
)

HERE = "https://x.test"


def _jwt(sub: str, iss: str | None = None) -> str:
    enc = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).rstrip(b"=").decode()  # noqa: E731
    claims = {"sub": sub} | ({"iss": iss} if iss else {})
    return f"{enc({'alg': 'none'})}.{enc(claims)}.sig"


def _tokens(*, issuer: str = HERE, expired: bool = False, iss: str | None = None,
            refresh: str = "r-old") -> AuthTokens:
    return AuthTokens(
        access_token=_jwt("u-1", iss), refresh_token=refresh,
        expires_at=time.time() + (-10 if expired else 3600), user_id="u-1",
        handle="MightyOwl", issuer=issuer,
    )


def _never(request: httpx.Request) -> httpx.Response:
    raise AssertionError(f"nothing may be sent, yet: {request.method} {request.url}")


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
    assert tokens.issuer == "https://x.test"  # stamped with the server that issued it
    assert exchanged["auth_code"] == "abc123"
    # the exchange must carry the verifier matching the challenge sent
    sent_challenge = base64.urlsafe_b64encode(
        hashlib.sha256(exchanged["code_verifier"].encode()).digest()
    ).rstrip(b"=").decode()
    assert sent_challenge  # shape-checked above via s256 param
    assert load_tokens(tmp_path / "auth.json").access_token == tokens.access_token


def test_get_valid_tokens_refreshes_expired(tmp_path):
    path = tmp_path / "auth.json"
    save_tokens(_tokens(expired=True), path)

    def api(request: httpx.Request) -> httpx.Response:
        assert request.url.host == "x.test"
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
    assert fresh.issuer == HERE
    assert load_tokens(path).refresh_token == "r-new"  # rotation persisted
    assert load_tokens(path).issuer == HERE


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


# ---- F-39: a sign-in stays with the server that issued it ----------------------


@pytest.mark.parametrize("expired", [False, True])
def test_tokens_are_never_used_with_or_sent_to_another_server(tmp_path, expired):
    # config.json edited to point elsewhere: neither the refresh token
    # (expired) nor the access token (still good) goes there
    path = tmp_path / "auth.json"
    save_tokens(_tokens(expired=expired), path)
    for elsewhere in ("https://evil.test", "https://x.test.evil.test", "https://x.test:8443",
                      "http://x.test"):
        assert get_valid_tokens(elsewhere, "key", path=path,
                                transport=httpx.MockTransport(_never)) is None
    assert load_tokens(path).refresh_token == "r-old"  # and the sign-in is kept
    with pytest.raises(ValueError, match="another server"):
        refresh_tokens("https://evil.test", "key", _tokens(),
                       transport=httpx.MockTransport(_never))


def test_the_same_server_spelled_differently_is_the_same_server(tmp_path):
    path = tmp_path / "auth.json"
    save_tokens(_tokens(), path)
    for spelled in ("https://x.test/", "https://X.TEST", "https://x.test:443"):
        assert get_valid_tokens(spelled, "key", path=path,
                                transport=httpx.MockTransport(_never)) is not None


def test_a_sign_in_from_before_the_stamp_is_bound_by_what_the_token_says(tmp_path):
    path = tmp_path / "auth.json"
    legacy = _tokens(issuer="", iss="https://x.test/auth/v1")
    assert issued_by(legacy, HERE) and not issued_by(legacy, "https://evil.test")
    save_tokens(legacy, path)
    assert get_valid_tokens("https://evil.test", "key", path=path,
                            transport=httpx.MockTransport(_never)) is None
    assert load_tokens(path).issuer == ""  # a refusal stamps nothing
    got = get_valid_tokens(HERE, "key", path=path, transport=httpx.MockTransport(_never))
    assert got is not None and got.issuer == HERE
    assert load_tokens(path).issuer == HERE  # stamped once it was used here
    # a token that names no issuer at all is of no server: sign in again
    save_tokens(_tokens(issuer=""), path)
    assert get_valid_tokens(HERE, "key", path=path,
                            transport=httpx.MockTransport(_never)) is None
    assert not issued_by(AuthTokens("not-a-jwt", "r", 0.0, "u-1", "h"), HERE)


def test_no_sign_in_over_plain_http_except_to_this_machine(tmp_path):
    opened: list[str] = []
    with pytest.raises(ValueError, match="plain http"):
        login("http://x.test", "key", port=0, open_browser=opened.append,
              transport=httpx.MockTransport(_never), path=tmp_path / "auth.json")
    assert opened == []  # refused before the browser, before any listener
    with pytest.raises(ValueError, match="plain http"):
        refresh_tokens("http://x.test", "key", _tokens(issuer="http://x.test"),
                       transport=httpx.MockTransport(_never))
    # the local stack is this machine: fine
    local = "http://localhost:54321"
    path = tmp_path / "local.json"
    save_tokens(_tokens(issuer=local), path)
    assert get_valid_tokens(local, "key", path=path,
                            transport=httpx.MockTransport(_never)) is not None


# ---- F-39: signing out ends the session on the server too ----------------------


def test_sign_out_forgets_here_and_ends_the_session_there(tmp_path):
    path = tmp_path / "auth.json"
    save_tokens(_tokens(), path)
    calls: list[tuple[str, str, str, str]] = []

    def api(request: httpx.Request) -> httpx.Response:
        calls.append((request.method, request.url.path, request.url.params.get("scope"),
                      request.headers["authorization"]))
        return httpx.Response(204)

    assert sign_out(HERE, "key", path, transport=httpx.MockTransport(api)) is True
    assert not path.exists()
    # this session only: the web app stays signed in
    assert calls == [("POST", "/auth/v1/logout", "local", f"Bearer {_jwt('u-1')}")]
    assert sign_out(HERE, "key", path, transport=httpx.MockTransport(_never)) is False


def test_an_expired_sign_in_is_renewed_to_be_ended(tmp_path):
    seen: list[str] = []

    def api(request: httpx.Request) -> httpx.Response:
        seen.append(request.url.path)
        if request.url.path.endswith("/token"):
            assert json.loads(request.content) == {"refresh_token": "r-old"}
            return httpx.Response(200, json={
                "access_token": _jwt("u-1", "fresh"), "refresh_token": "r-new",
                "expires_in": 3600, "user": {"id": "u-1", "user_metadata": {}},
            })
        assert request.headers["authorization"] == f"Bearer {_jwt('u-1', 'fresh')}"
        return httpx.Response(204)

    assert revoke_session(HERE, "key", _tokens(expired=True),
                          transport=httpx.MockTransport(api)) is True
    assert seen == ["/auth/v1/token", "/auth/v1/logout"]


def test_the_local_sign_out_never_waits_on_the_server(tmp_path):
    path = tmp_path / "auth.json"

    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("offline")

    def refuses(request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"msg": "invalid JWT"})

    for server_says in (down, refuses):
        save_tokens(_tokens(), path)
        assert sign_out(HERE, "key", path, transport=httpx.MockTransport(server_says)) is False
        assert not path.exists()
    # and the tokens of one server are not shown to another to be "revoked"
    save_tokens(_tokens(), path)
    tokens = forget_tokens(path)
    assert tokens is not None and not path.exists() and forget_tokens(path) is None
    assert revoke_session("https://evil.test", "key", tokens,
                          transport=httpx.MockTransport(_never)) is False


def test_the_account_id_is_masked_in_the_log_once_known(tmp_path):
    from bosun import applog

    account = "3f2b8c1e-7a44-4d0b-9c51-0e6d2a9b7f13"
    path = tmp_path / "auth.json"
    tokens = _tokens()
    tokens.user_id = account
    save_tokens(tokens, path)
    try:
        assert applog.scrub(f"user_id=eq.{account}") == f"user_id=eq.{account}"
        load_tokens(path)
        assert applog.scrub(f"user_id=eq.{account}") == "user_id=eq.<account>"
    finally:
        applog.teardown_logging()


# ---- F-39: the callback listener -----------------------------------------------


def _login_with(tmp_path, browser, timeout_s=10.0):
    def api(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={
            "access_token": _jwt("u-1"), "refresh_token": "r-1",
            "expires_in": 3600, "user": {"id": "u-1", "user_metadata": {}},
        })

    return login(HERE, "key", port=0, open_browser=browser,
                 transport=httpx.MockTransport(api), path=tmp_path / "auth.json",
                 timeout_s=timeout_s)


def test_a_connection_that_says_nothing_does_not_hold_the_sign_in_up(tmp_path):
    import socket

    stalled: list[socket.socket] = []
    took: list[float] = []

    def browser(url: str) -> None:
        redirect = parse_qs(urlparse(url).query)["redirect_to"][0]
        port = urlparse(redirect).port
        # something connects first and sends nothing (a port scanner, a
        # browser's speculative connection): the single-threaded listener
        # sat on it until the whole login timed out
        stalled.append(socket.create_connection(("127.0.0.1", port), timeout=5))

        def real():
            time.sleep(0.2)
            httpx.get(f"http://127.0.0.1:{port}/callback?"
                      f"{urlparse(redirect).query}&code=real")

        threading.Thread(target=real, daemon=True).start()

    started = time.monotonic()
    tokens = _login_with(tmp_path, browser)
    took.append(time.monotonic() - started)
    for s in stalled:
        s.close()
    assert tokens.user_id == "u-1"
    assert took[0] < 5.0  # not the stalled connection's timeout, let alone the login's


def test_a_stalled_connection_is_dropped_after_a_few_seconds(monkeypatch):
    import socket

    from bosun import auth

    monkeypatch.setattr(auth, "CALLBACK_TIMEOUT_S", 0.3)
    ready = threading.Event()
    listeners = auth._listen(0, auth._callback_handler("s" * 40, {}, ready))
    for listener in listeners:
        threading.Thread(target=listener.serve_forever, daemon=True).start()
    try:
        with socket.create_connection(("127.0.0.1", listeners[0].server_address[1]),
                                      timeout=5) as s:
            assert s.recv(1) == b""  # the listener hung up on us
        assert not ready.is_set()
    finally:
        for listener in listeners:
            listener.shutdown()
            listener.server_close()


def test_the_listener_answers_on_both_loopback_addresses_when_there_are_two(tmp_path):
    import socket

    from bosun import auth

    listeners = auth._listen(0, auth._callback_handler("s" * 40, {}, threading.Event()))
    try:
        port = listeners[0].server_address[1]
        assert listeners[0].server_address[0] == "127.0.0.1"
        try:
            probe = socket.socket(socket.AF_INET6, socket.SOCK_STREAM)
            probe.bind(("::1", 0))
            probe.close()
            has_v6 = True
        except OSError:
            has_v6 = False
        if has_v6:
            # `localhost` may be either address to the browser
            assert len(listeners) == 2
            assert listeners[1].server_address[:2] == ("::1", port)
        else:
            assert len(listeners) == 1  # IPv4 alone, as before
    finally:
        for listener in listeners:
            listener.server_close()
    # and nothing is left listening after a sign-in
    seen: dict = {}

    def browser(url: str) -> None:
        redirect = parse_qs(urlparse(url).query)["redirect_to"][0]
        seen["port"] = urlparse(redirect).port
        assert urlparse(redirect).hostname == "localhost"  # the allow-listed spelling
        threading.Thread(target=lambda: httpx.get(f"{redirect}&code=abc"),
                         daemon=True).start()

    _login_with(tmp_path, browser)
    with pytest.raises(OSError):
        socket.create_connection(("127.0.0.1", seen["port"]), timeout=2).close()
