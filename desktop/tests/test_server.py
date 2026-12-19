"""The server address (F-39, DSK-5): https only, plain http for this
machine alone; one spelling per server so a sign-in can be bound to it."""

from __future__ import annotations

import pytest

from bosun import server
from bosun.sync.client import rest_client


def test_origin_is_one_spelling_per_server():
    same = ["https://x.supabase.co", "https://X.Supabase.co/", "https://x.supabase.co:443",
            "https://x.supabase.co/auth/v1", " https://x.supabase.co/rest/v1?select=* "]
    assert {server.origin(u) for u in same} == {"https://x.supabase.co"}
    assert server.origin("https://x.supabase.co:8443") == "https://x.supabase.co:8443"
    assert server.origin("http://localhost:54321/") == "http://localhost:54321"
    assert server.origin("http://[::1]:54321") == "http://[::1]:54321"
    # a look-alike is another server; credentials before the host do not change it
    assert server.origin("https://x.supabase.co.evil.test") != server.origin(same[0])
    assert server.origin("https://x.supabase.co@evil.test") == "https://evil.test"
    for junk in ("", "x.supabase.co", "ftp://x.test", "https://", "file:///etc/passwd",
                 "https://x.test:notaport"):
        assert server.origin(junk) == ""


def test_plain_http_is_for_this_machine_only():
    for fine in ("https://x.supabase.co", "https://bosun.localhost", "http://localhost:54321",
                 "http://127.0.0.1:54321", "http://[::1]:54321", "http://bosun.localhost"):
        assert server.problem(fine) == ""
        server.require(fine)
    for refused in ("http://x.supabase.co", "http://192.168.1.20:54321",
                    "http://localhost.evil.test", "http://127.0.0.1.evil.test", "nonsense", ""):
        assert server.problem(refused)
        with pytest.raises(ValueError):
            server.require(refused)
    assert "plain http" in server.problem("http://x.supabase.co")


def test_the_rest_client_never_carries_the_token_over_plain_http():
    with pytest.raises(ValueError, match="plain http"):
        rest_client("http://x.supabase.co", "anon", "the-access-token")
    rest_client("https://x.supabase.co", "anon", "the-access-token").close()
    rest_client("http://localhost:54321", "anon", "the-access-token").close()
