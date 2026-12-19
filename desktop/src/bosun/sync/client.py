"""The PostgREST client the pushes share (042): the signed-in user's
headers (feature 006 — every write runs as the user, RLS enforces
it), the optional History channel header, one place a test injects a
transport. The refinery push and the box sync both build on it.
"""

from __future__ import annotations

import httpx

from bosun import server

LOGIN_HINT = "not signed in — run: uv run python -m bosun.login"
CHANNEL_HEADER = "x-bosun-channel"
DEFAULT_PREFER = "resolution=merge-duplicates,return=representation"


def rest_client(
    supabase_url: str,
    supabase_key: str,
    auth_token: str,
    *,
    channel: str | None = None,
    prefer: str = DEFAULT_PREFER,
    timeout: float = 30,
    transport: httpx.BaseTransport | None = None,
) -> httpx.Client:
    """A client rooted at `/rest/v1` with the user's bearer token. The
    `channel` lands in History as the write's origin ('scan' for a
    sweep, which the RPC pins anyway)."""
    if not auth_token:
        raise ValueError(LOGIN_HINT)
    server.require(supabase_url)  # the bearer token never crosses plain http
    headers = {
        "apikey": supabase_key,
        "authorization": f"Bearer {auth_token}",
        "content-type": "application/json",
        "prefer": prefer,
    }
    if channel:
        headers[CHANNEL_HEADER] = channel
    return httpx.Client(
        base_url=f"{supabase_url}/rest/v1", headers=headers, timeout=timeout, transport=transport
    )
