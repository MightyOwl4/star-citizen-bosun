"""Which server the player's sign-in may be spoken to (F-39, DSK-5).

The server address comes from config.json or an environment variable —
both are things another program on the machine can edit. Two rules
keep an edited address from walking off with the sign-in:

- **https only.** Plain http is accepted for this machine alone
  (`localhost`, `127.0.0.1`, `::1`, `*.localhost` — the local stack).
- **Tokens stay with their issuer.** A sign-in is stamped with the
  origin of the server that issued it (:mod:`bosun.auth`) and is never
  sent — not the access token, not the refresh token — to any other.

Pure: no I/O.
"""

from __future__ import annotations

from urllib.parse import urlsplit

_THIS_MACHINE = frozenset({"localhost", "127.0.0.1", "::1"})


def _parts(url: str) -> tuple[str, str, int | None] | None:
    """(scheme, host, port) of an http(s) address, or None."""
    try:
        parts = urlsplit((url or "").strip())
        scheme, host, port = parts.scheme.lower(), (parts.hostname or "").lower(), parts.port
    except ValueError:
        return None
    if scheme not in ("http", "https") or not host:
        return None
    return scheme, host, port


def origin(url: str) -> str:
    """`scheme://host[:port]` in one spelling (lower case, the default
    port left out, no path), or "" when `url` is no http(s) address.
    Two addresses are the same server exactly when their origins match."""
    parts = _parts(url)
    if parts is None:
        return ""
    scheme, host, port = parts
    shown = f"[{host}]" if ":" in host else host
    default = 443 if scheme == "https" else 80
    return f"{scheme}://{shown}" + (f":{port}" if port and port != default else "")


def is_this_machine(host: str) -> bool:
    host = host.lower().strip("[]")
    return host in _THIS_MACHINE or host.endswith(".localhost")


def problem(url: str) -> str:
    """Why `url` may not be used as the server, in words; "" = fine."""
    parts = _parts(url)
    if parts is None:
        return "is not an http(s) address"
    scheme, host, _port = parts
    if scheme == "https" or is_this_machine(host):
        return ""
    return ("is plain http — the sign-in would cross the network unprotected "
            "(http is accepted for this machine only)")


def require(url: str) -> None:
    """Raise ValueError when `url` may not be used as the server."""
    why = problem(url)
    if why:
        raise ValueError(f"the server address {url!r} {why}")
