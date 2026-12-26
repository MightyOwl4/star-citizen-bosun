"""The player's own handle, as Bosun knows it (066 T31).

The sign-in provider sends a name of its own — with Google that is
often a real one. The handle is the name the player chose on the
website and the one other players see (00118), so that is what the
window shows. One read of the caller's own `users` row, at the server
that issued the sign-in; nothing is written and nothing is kept on
disk.
"""

from __future__ import annotations

from dataclasses import dataclass

import httpx

from bosun.auth import AuthTokens
from bosun.sync.client import rest_client


@dataclass(frozen=True)
class Profile:
    user_id: str
    handle: str
    chosen: bool  # False: the website still asks for one, and shares name no owner


def read_profile(
    supabase_url: str,
    supabase_key: str,
    tokens: AuthTokens,
    transport: httpx.BaseTransport | None = None,
) -> Profile | None:
    """The signed-in account's handle, or None when the row is not
    there. Raises on a server that cannot be reached or says no."""
    with rest_client(
        supabase_url, supabase_key, tokens.access_token, prefer="", timeout=15, transport=transport
    ) as c:
        resp = c.get(
            "/users", params={"select": "handle,handle_chosen", "id": f"eq.{tokens.user_id}"}
        )
        resp.raise_for_status()
        rows = resp.json()
    if not rows:
        return None
    return Profile(
        user_id=tokens.user_id,
        handle=str(rows[0].get("handle") or ""),
        chosen=bool(rows[0].get("handle_chosen")),
    )


def auth_line(profile: Profile | None) -> str:
    """What the window says beside the Sign out button. Without a
    profile it names nobody: the provider's name is never shown."""
    if profile is None:
        return "signed in"
    if not profile.chosen or not profile.handle:
        return "signed in — no handle chosen yet"
    return f"signed in: {profile.handle}"
