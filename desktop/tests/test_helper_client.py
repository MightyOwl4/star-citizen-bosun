"""The helper's HTTP client (F-39, DSK-9): straight to the endpoint the
player set, never through a proxy taken from the system or environment."""

from __future__ import annotations

from bosun.extract.helper.client import HelperClient


def test_the_helper_client_ignores_the_system_proxy(monkeypatch):
    for name in ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy",
                 "all_proxy"):
        monkeypatch.setenv(name, "http://proxy.corp.test:3128")
    monkeypatch.delenv("NO_PROXY", raising=False)
    monkeypatch.delenv("no_proxy", raising=False)
    client = HelperClient("http://192.168.1.20:11434", "m")._http()
    try:
        assert client.trust_env is False
        # no proxy transport was mounted for any scheme
        assert all(transport is None for transport in client._mounts.values())
    finally:
        client.close()
