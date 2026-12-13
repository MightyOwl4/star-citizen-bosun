"""Supabase PKCE login for the desktop app (feature 006).

System browser + localhost loopback + PKCE — the pattern that keeps a
public desktop client secret-free: the user signs in with their real
browser (password manager and all), the one-time code comes back on a
loopback redirect, and the code exchange is protected by the PKCE
verifier only this process knows.

Tokens live in ~/.bosun/auth.json and refresh transparently; every
push then runs as the signed-in user, and RLS scopes it to their rows.
The file is a :mod:`bosun.secretstore` envelope (DPAPI on Windows), so
the long-lived refresh token never sits on disk in the clear; a
pre-envelope plaintext file is read once and re-saved protected.

The loopback redirect carries a per-login ``state`` nonce; the
callback handler answers 400 to anything that does not echo it (a
stray local page hitting ``/callback?code=…`` cannot end the wait with
a bogus code) and keeps listening for the real redirect.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import secrets
import threading
import time
import webbrowser
from dataclasses import asdict, dataclass
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlparse

import httpx

from bosun import secretstore

# Must be in the Supabase redirect allow-list. The redirect carries a
# `?state=` query, so the allow-list entry has to admit it:
# `http://localhost:8734/callback*` (gobwas glob; `*` stops at `/` and `.`,
# neither of which a token_urlsafe nonce contains).
LOOPBACK_PORT = 8734
LOGIN_HINT = "not signed in — run:  uv run python -m bosun.login"

_DONE_PAGE = """<!doctype html><meta charset="utf-8">
<title>Bosun — signed in</title>
<body style="font-family:sans-serif;background:#2a2a2c;color:#e8e6e3;
display:grid;place-items:center;height:100vh;margin:0">
<div style="text-align:center"><h2>Signed in ✓</h2>
<p>You can close this tab and return to Bosun.</p></div>""".encode()


@dataclass
class AuthTokens:
    access_token: str
    refresh_token: str
    expires_at: float  # unix seconds
    user_id: str
    handle: str


def auth_path() -> Path:
    return Path(os.path.expanduser("~")) / ".bosun" / "auth.json"


def _jwt_claims(token: str) -> dict:
    payload = token.split(".")[1]
    payload += "=" * (-len(payload) % 4)
    return json.loads(base64.urlsafe_b64decode(payload))


def _handle_from(user: dict) -> str:
    meta = user.get("user_metadata") or {}
    custom = meta.get("custom_claims") or {}
    return (
        custom.get("global_name")
        or meta.get("global_name")
        or meta.get("full_name")
        or meta.get("name")
        or meta.get("preferred_username")
        or (user.get("email") or "").split("@")[0]
        or user.get("id", "")[:8]
    )


def _tokens_from_response(data: dict) -> AuthTokens:
    user = data.get("user") or {}
    return AuthTokens(
        access_token=data["access_token"],
        refresh_token=data["refresh_token"],
        expires_at=time.time() + float(data.get("expires_in", 3600)),
        user_id=user.get("id") or _jwt_claims(data["access_token"])["sub"],
        handle=_handle_from(user),
    )


def save_tokens(tokens: AuthTokens, path: Path | None = None) -> None:
    path = path or auth_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    envelope = secretstore.seal(json.dumps(asdict(tokens)).encode("utf-8"))
    path.write_text(json.dumps(envelope, indent=2), encoding="utf-8")
    try:
        path.chmod(0o600)  # best-effort: a no-op on NTFS, hence the envelope
    except OSError:
        pass


def load_tokens(path: Path | None = None) -> AuthTokens | None:
    """Stored tokens, or None when there is nothing usable on disk.

    Unreadable means *any* of: missing, corrupt JSON, an envelope this
    platform/account cannot open (other codec, other machine), wrong
    shape. A plaintext pre-envelope file is accepted once and re-saved
    sealed — one-way upgrade, nothing to do for the user.
    """
    path = path or auth_path()
    if not path.exists():
        return None
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError, UnicodeDecodeError):
        return None
    if secretstore.is_envelope(raw):
        inner = secretstore.open_envelope(raw)
        if inner is None:
            return None
        try:
            return AuthTokens(**json.loads(inner))
        except (json.JSONDecodeError, UnicodeDecodeError, TypeError):
            return None
    # legacy plaintext {access_token, refresh_token, ...}
    try:
        tokens = AuthTokens(**raw)
    except TypeError:
        return None
    try:
        save_tokens(tokens, path)  # migrate: never leave it in the clear
    except OSError:
        pass
    return tokens


def refresh_tokens(
    supabase_url: str,
    supabase_key: str,
    tokens: AuthTokens,
    transport: httpx.BaseTransport | None = None,
) -> AuthTokens:
    with httpx.Client(transport=transport, timeout=30) as c:
        resp = c.post(
            f"{supabase_url}/auth/v1/token",
            params={"grant_type": "refresh_token"},
            headers={"apikey": supabase_key, "content-type": "application/json"},
            json={"refresh_token": tokens.refresh_token},
        )
        resp.raise_for_status()
        return _tokens_from_response(resp.json())


_refresh_lock = threading.Lock()


def get_valid_tokens(
    supabase_url: str,
    supabase_key: str,
    path: Path | None = None,
    transport: httpx.BaseTransport | None = None,
) -> AuthTokens | None:
    """Stored tokens, refreshed if (nearly) expired; None if never
    logged in or the refresh token was revoked."""
    # one refresh at a time: the logbook's worker thread asks too (056),
    # and two threads spending the same refresh token would sign the
    # player out
    with _refresh_lock:
        tokens = load_tokens(path)
        if tokens is None:
            return None
        if time.time() < tokens.expires_at - 60:
            return tokens
        try:
            fresh = refresh_tokens(supabase_url, supabase_key, tokens, transport)
        except httpx.HTTPError:
            return None
        save_tokens(fresh, path)
        return fresh


def callback_code(request_path: str, expected_state: str) -> str | None:
    """The auth code from a loopback request, or None if it must be ignored.

    Pure: the handler and the tests share it. A callback is accepted
    only when it is ``/callback``, carries a non-empty ``code`` and
    echoes exactly the ``state`` this login minted. Anything else is a
    stray or hostile local request — 400, keep waiting.
    """
    url = urlparse(request_path)
    if url.path != "/callback":
        return None
    qs = parse_qs(url.query)
    code = (qs.get("code") or [""])[0]
    state = (qs.get("state") or [""])[0]
    if not code or not secrets.compare_digest(state, expected_state):
        return None
    return code


def _callback_handler(expected_state: str, result: dict[str, str], ready: threading.Event):
    class Callback(BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802 (http.server API)
            code = callback_code(self.path, expected_state)
            if code is None:
                # Wrong/missing state or no code: refuse, but the wait
                # goes on — the genuine redirect may still arrive.
                self.send_response(400)
                self.end_headers()
                return
            if not result:  # first good callback wins; the rest are no-ops
                result["code"] = code
            self.send_response(200)
            self.send_header("content-type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(_DONE_PAGE)
            ready.set()

        def log_message(self, *args):  # silence request logging
            pass

    return Callback


def login(
    supabase_url: str,
    supabase_key: str,
    provider: str = "discord",
    port: int = LOOPBACK_PORT,
    timeout_s: float = 180,
    open_browser=webbrowser.open,
    transport: httpx.BaseTransport | None = None,
    path: Path | None = None,
) -> AuthTokens:
    verifier = secrets.token_urlsafe(64)
    challenge = (
        base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
        .rstrip(b"=")
        .decode()
    )
    # Per-login nonce the redirect must echo. It rides on `redirect_to`
    # rather than as a `state` query of /authorize: GoTrue forwards
    # unknown /authorize params to the IdP, where a client `state`
    # would clobber its own signed state and break the callback.
    state = secrets.token_urlsafe(32)

    result: dict[str, str] = {}
    ready = threading.Event()

    server = HTTPServer(("127.0.0.1", port), _callback_handler(state, result, ready))
    actual_port = server.server_address[1]
    redirect = f"http://localhost:{actual_port}/callback?" + urlencode({"state": state})
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        authorize = f"{supabase_url}/auth/v1/authorize?" + urlencode({
            "provider": provider,
            "redirect_to": redirect,
            "code_challenge": challenge,
            "code_challenge_method": "s256",
        })
        open_browser(authorize)
        if not ready.wait(timeout_s):
            raise TimeoutError("login timed out — no callback from the browser")
    finally:
        server.shutdown()

    with httpx.Client(transport=transport, timeout=30) as c:
        resp = c.post(
            f"{supabase_url}/auth/v1/token",
            params={"grant_type": "pkce"},
            headers={"apikey": supabase_key, "content-type": "application/json"},
            json={"auth_code": result["code"], "code_verifier": verifier},
        )
        resp.raise_for_status()
        tokens = _tokens_from_response(resp.json())
    save_tokens(tokens, path)
    return tokens
