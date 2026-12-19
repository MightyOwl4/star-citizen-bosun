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

Since 1.0 (F-39): a sign-in is stamped with the server that issued it
and used with no other (an edited config.json cannot send the refresh
token elsewhere), the server must be https (:mod:`bosun.server`), and
signing out ends the session on the server too, not only here. The
callback listener answers on both loopback addresses — the redirect
says ``localhost``, which a browser may resolve to ``::1`` — and each
connection on its own thread with a short timeout, so one that
connects and says nothing no longer holds the sign-in up.
"""

from __future__ import annotations

import base64
import hashlib
import json
import logging
import os
import secrets
import socket
import threading
import time
import webbrowser
from dataclasses import asdict, dataclass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlparse

import httpx

from bosun import applog, secretstore, server

log = logging.getLogger("bosun.auth")

# Must be in the Supabase redirect allow-list. The redirect carries a
# `?state=` query, so the allow-list entry has to admit it:
# `http://localhost:8734/callback*` (gobwas glob; `*` stops at `/` and `.`,
# neither of which a token_urlsafe nonce contains).
LOOPBACK_PORT = 8734
CALLBACK_TIMEOUT_S = 5.0  # what one connection to the callback listener gets
REVOKE_TIMEOUT_S = 10.0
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
    # the origin of the server that issued them; "" in a file saved
    # before 1.0, which is then read off the token itself (`iss`)
    issuer: str = ""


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


def _tokens_from_response(data: dict, issuer: str = "") -> AuthTokens:
    user = data.get("user") or {}
    return _known(AuthTokens(
        access_token=data["access_token"],
        refresh_token=data["refresh_token"],
        expires_at=time.time() + float(data.get("expires_in", 3600)),
        user_id=user.get("id") or _jwt_claims(data["access_token"])["sub"],
        handle=_handle_from(user),
        issuer=issuer,
    ))


def _known(tokens: AuthTokens) -> AuthTokens:
    """The account id never goes into bosun.log (players post that file
    when asking for help): from here on the log shows `<account>`."""
    applog.redact(tokens.user_id, "<account>")
    return tokens


def issued_by(tokens: AuthTokens, supabase_url: str) -> bool:
    """Whether `supabase_url` is the server these tokens came from. A
    file from before 1.0 carries no stamp: the access token names its
    issuer itself (`iss`), and a token that does not is of no server."""
    here = server.origin(supabase_url)
    if not here:
        return False
    if tokens.issuer:
        return tokens.issuer == here
    try:
        return server.origin(str(_jwt_claims(tokens.access_token).get("iss") or "")) == here
    except (ValueError, IndexError, AttributeError):
        return False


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
            return _known(AuthTokens(**json.loads(inner)))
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
    return _known(tokens)


def refresh_tokens(
    supabase_url: str,
    supabase_key: str,
    tokens: AuthTokens,
    transport: httpx.BaseTransport | None = None,
) -> AuthTokens:
    """Spend the refresh token — at the server that issued it and at no
    other (ValueError otherwise, and nothing is sent)."""
    server.require(supabase_url)
    if not issued_by(tokens, supabase_url):
        raise ValueError("this sign-in is of another server: it is not sent to this one")
    with httpx.Client(transport=transport, timeout=30) as c:
        resp = c.post(
            f"{supabase_url}/auth/v1/token",
            params={"grant_type": "refresh_token"},
            headers={"apikey": supabase_key, "content-type": "application/json"},
            json={"refresh_token": tokens.refresh_token},
        )
        resp.raise_for_status()
        return _tokens_from_response(resp.json(), server.origin(supabase_url))


_refresh_lock = threading.Lock()


def get_valid_tokens(
    supabase_url: str,
    supabase_key: str,
    path: Path | None = None,
    transport: httpx.BaseTransport | None = None,
) -> AuthTokens | None:
    """Stored tokens, refreshed if (nearly) expired; None if never
    logged in or the refresh token was revoked — and None, with nothing
    sent, when `supabase_url` is not the server that issued them (or is
    plain http): the caller is "not signed in" there."""
    # one refresh at a time: the logbook's worker thread asks too (056),
    # and two threads spending the same refresh token would sign the
    # player out
    with _refresh_lock:
        tokens = load_tokens(path)
        if tokens is None:
            return None
        if server.problem(supabase_url) or not issued_by(tokens, supabase_url):
            _warn_once("the stored sign-in is of another server than the one configured "
                       "(or that one is not https): it is not used — sign in again")
            return None
        if not tokens.issuer:
            # a pre-1.0 file whose token names this server: stamp it
            tokens.issuer = server.origin(supabase_url)
            try:
                save_tokens(tokens, path)
            except OSError:
                pass
        if time.time() < tokens.expires_at - 60:
            return tokens
        try:
            fresh = refresh_tokens(supabase_url, supabase_key, tokens, transport)
        except httpx.HTTPError:
            return None
        save_tokens(fresh, path)
        return fresh


_warned: set[str] = set()


def _warn_once(message: str) -> None:
    # get_valid_tokens is asked many times a minute: one line, not a flood
    if message not in _warned:
        _warned.add(message)
        log.warning(message)


def forget_tokens(path: Path | None = None) -> AuthTokens | None:
    """Sign out on THIS machine: the stored tokens are removed and
    handed back (for :func:`revoke_session`), or None if there were none."""
    path = path or auth_path()
    with _refresh_lock:  # not between another thread's refresh and its save
        tokens = load_tokens(path)
        path.unlink(missing_ok=True)
    return tokens


def revoke_session(
    supabase_url: str,
    supabase_key: str,
    tokens: AuthTokens,
    transport: httpx.BaseTransport | None = None,
) -> bool:
    """End the session on the server (this session only: the web app
    stays signed in). True when the server confirmed. Deleting the file
    alone left a session alive that a copy of the refresh token could
    go on using. Asked only of the server that issued the tokens."""
    if server.problem(supabase_url) or not issued_by(tokens, supabase_url):
        return False
    try:
        if time.time() >= tokens.expires_at - 60:
            # a lapsed access token cannot sign itself out: renew, then end
            tokens = refresh_tokens(supabase_url, supabase_key, tokens, transport)
        with httpx.Client(transport=transport, timeout=REVOKE_TIMEOUT_S) as c:
            resp = c.post(
                f"{supabase_url}/auth/v1/logout",
                params={"scope": "local"},
                headers={"apikey": supabase_key,
                         "authorization": f"Bearer {tokens.access_token}"},
            )
        return resp.status_code < 300
    except (httpx.HTTPError, ValueError):
        return False


def sign_out(
    supabase_url: str,
    supabase_key: str,
    path: Path | None = None,
    transport: httpx.BaseTransport | None = None,
) -> bool:
    """Forget the sign-in here, then end it on the server. The local
    part always happens; True when the server confirmed its part."""
    tokens = forget_tokens(path)
    if tokens is None:
        return False
    return revoke_session(supabase_url, supabase_key, tokens, transport)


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

    # a connection that says nothing is dropped after this long (the
    # socket's timeout; http.server closes the connection on it)
    Callback.timeout = CALLBACK_TIMEOUT_S
    return Callback


class _Listener(ThreadingHTTPServer):
    """One loopback address. A thread per connection: a connection
    that stalls holds up nobody (a single-threaded listener waited on
    it, and the real redirect behind it, until the login timed out)."""

    daemon_threads = True

    def handle_error(self, request, client_address) -> None:
        pass  # a stalled or broken connection is not news (and not for stderr)


class _Listener6(_Listener):
    address_family = socket.AF_INET6


def _listen(port: int, handler) -> list[ThreadingHTTPServer]:
    """The callback listeners: 127.0.0.1 (must bind) and ::1 on the same
    port (when the machine has IPv6 loopback and the port is free there).
    The redirect says `localhost`; whichever address the browser makes
    of it, the answer is ours."""
    servers: list[ThreadingHTTPServer] = [_Listener(("127.0.0.1", port), handler)]
    try:
        servers.append(_Listener6(("::1", servers[0].server_address[1]), handler))
    except OSError:
        pass  # no IPv6 here, or the port is taken there: IPv4 alone, as before
    return servers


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
    server.require(supabase_url)  # ValueError: nothing is opened, nothing is sent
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

    listeners = _listen(port, _callback_handler(state, result, ready))
    actual_port = listeners[0].server_address[1]
    redirect = f"http://localhost:{actual_port}/callback?" + urlencode({"state": state})
    for listener in listeners:
        threading.Thread(target=listener.serve_forever, daemon=True).start()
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
        for listener in listeners:
            listener.shutdown()
            listener.server_close()

    with httpx.Client(transport=transport, timeout=30) as c:
        resp = c.post(
            f"{supabase_url}/auth/v1/token",
            params={"grant_type": "pkce"},
            headers={"apikey": supabase_key, "content-type": "application/json"},
            json={"auth_code": result["code"], "code_verifier": verifier},
        )
        resp.raise_for_status()
        tokens = _tokens_from_response(resp.json(), server.origin(supabase_url))
    save_tokens(tokens, path)
    return tokens
