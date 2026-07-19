"""Sign the desktop app in via the system browser (PKCE loopback).

    uv run python -m bosun.login [--provider discord|google]

Host-run like the GUI (needs a browser). Tokens land in
~/.bosun/auth.json; every capture push then runs as this user.
"""

from __future__ import annotations

import argparse
import sys

from bosun.auth import login
from bosun.config import load_config


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="bosun.login")
    ap.add_argument("--provider", choices=("discord", "google"), default="discord")
    args = ap.parse_args(argv)

    config = load_config()
    if not config.supabase_url:
        print("configure BOSUN_SUPABASE_URL (or ~/.bosun/config.json) first", file=sys.stderr)
        return 2
    print(f"Opening your browser for {args.provider} sign-in…")
    tokens = login(config.supabase_url, config.supabase_key, provider=args.provider)
    print(f"Signed in as {tokens.handle} ({tokens.user_id})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
