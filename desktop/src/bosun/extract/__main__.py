"""Headless extraction CLI — the containerized E2E surface.

    uv run python -m bosun.extract <image> [--push] [--extractor ID]
                  [--vocab PATH] [--refresh-vocab]

Prints the validated RefineryScreen as JSON. --push writes to the
shared DB (needs BOSUN_SUPABASE_URL/KEY via env or ~/.bosun/config).
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import cv2

from bosun.config import load_config
from bosun.extract.base import make_extractor
from bosun.extract.validate import validate_screen
from bosun.vocab import default_cache_path, fetch_vocab, load_vocab, save_vocab


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="bosun.extract")
    ap.add_argument("image", type=Path)
    ap.add_argument("--push", action="store_true")
    ap.add_argument("--extractor", default=None, help="'local-ocr' or a provider id")
    ap.add_argument("--vocab", type=Path, default=None, help="vocab JSON path override")
    ap.add_argument("--refresh-vocab", action="store_true")
    args = ap.parse_args(argv)

    config = load_config()
    if args.extractor:
        config = type(config)(**{**config.__dict__, "extractor": args.extractor})

    vocab_path = args.vocab or default_cache_path()
    if args.refresh_vocab or not vocab_path.exists():
        if not config.supabase_url:
            print("no vocab cache and no BOSUN_SUPABASE_URL configured", file=sys.stderr)
            return 2
        vocab = fetch_vocab(config.supabase_url, config.supabase_key)
        save_vocab(vocab, vocab_path)
    else:
        vocab = load_vocab(vocab_path)

    img = cv2.imread(str(args.image))
    if img is None:
        print(f"cannot read image: {args.image}", file=sys.stderr)
        return 2

    extractor = make_extractor(config, vocab)
    screen = extractor.extract(img)
    validate_screen(screen, vocab)  # idempotent; covers raw backends
    print(json.dumps(screen.to_dict(), indent=1))

    if args.push:
        from bosun.auth import LOGIN_HINT, get_valid_tokens
        from bosun.sync.refinery import push_screen

        tokens = get_valid_tokens(config.supabase_url, config.supabase_key)
        if tokens is None:
            print(LOGIN_HINT, file=sys.stderr)
            return 2
        counts = push_screen(screen, config.supabase_url, config.supabase_key,
                             tokens.access_token, tokens.user_id)
        print(json.dumps({"pushed": counts}), file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
