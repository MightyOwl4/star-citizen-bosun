"""The window shows the player's Bosun handle, never the provider's name."""

from __future__ import annotations

import httpx
import pytest

from bosun.auth import AuthTokens
from bosun.profile import Profile, auth_line, read_profile

HERE = "https://x.test"


def _tokens() -> AuthTokens:
    return AuthTokens(access_token="a-1", refresh_token="r-1", expires_at=9e12,
                      user_id="u-1", handle="Real Name", issuer=HERE)


def test_reads_the_callers_own_row():
    seen: dict = {}

    def api(request: httpx.Request) -> httpx.Response:
        seen["method"] = request.method
        seen["path"] = request.url.path
        seen["params"] = dict(request.url.params)
        seen["auth"] = request.headers["authorization"]
        return httpx.Response(200, json=[{"handle": "Owl", "handle_chosen": True}])

    profile = read_profile(HERE, "key", _tokens(), transport=httpx.MockTransport(api))
    assert profile == Profile(user_id="u-1", handle="Owl", chosen=True)
    assert seen == {
        "method": "GET",
        "path": "/rest/v1/users",
        "params": {"select": "handle,handle_chosen", "id": "eq.u-1"},
        "auth": "Bearer a-1",
    }


def test_no_row_is_no_profile():
    api = lambda _r: httpx.Response(200, json=[])  # noqa: E731
    assert read_profile(HERE, "key", _tokens(), transport=httpx.MockTransport(api)) is None


def test_a_refusal_is_raised():
    api = lambda _r: httpx.Response(401, json={})  # noqa: E731
    with pytest.raises(httpx.HTTPStatusError):
        read_profile(HERE, "key", _tokens(), transport=httpx.MockTransport(api))


def test_never_over_plain_http():
    def never(_r):
        raise AssertionError("nothing may be sent")

    with pytest.raises(ValueError):
        read_profile("http://x.test", "key", _tokens(), transport=httpx.MockTransport(never))


def test_the_line_names_the_handle_and_never_the_providers_name():
    assert auth_line(Profile("u-1", "Owl", True)) == "signed in: Owl"
    # a handle that is still the provider's name is not shown
    assert auth_line(Profile("u-1", "Real Name", False)) == "signed in — no handle chosen yet"
    assert auth_line(None) == "signed in"
