"""Replay CLI (feature 041):

    uv run python -m bosun.replay [--kind refinery|boxes] [--captures DIR]
        [--fixtures DIR] [--readers ocr,helper,merged] [--helper-url URL]
        [--model NAME] [--vocab PATH] [--json OUT] [--limit N]

Scores each reader against the corpus and prints a Markdown table;
the merged column is the shipping gate (spec 041). Inside the dev
container the host's ollama is http://host.docker.internal:11434.
`--kind boxes` (042) scores the tooltip readers per field and the
tooltip finder's detection rate over retained sweeps and the kiosk
fixtures (`*.boxes.truth.json`).
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from dataclasses import replace
from pathlib import Path

import cv2

from bosun.config import load_config
from bosun.extract.helper.prompt import PROMPT_VERSION
from bosun.replay import Score, load_corpus, markdown_table, score_screen
from bosun.vocab import default_cache_path, load_vocab


def _git_sha() -> str:
    try:
        return subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True,
                              text=True, timeout=5, check=False).stdout.strip() or "?"
    except Exception:
        return "?"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="bosun.replay")
    ap.add_argument("--kind", choices=("refinery", "boxes"), default="refinery")
    ap.add_argument("--captures", type=Path, default=None,
                    help="retained captures dir (default ~/.bosun/captures)")
    ap.add_argument("--fixtures", type=Path, default=Path("fixtures"),
                    help="fixtures root with *.truth.json (default ./fixtures)")
    ap.add_argument("--readers", default="ocr,helper,merged")
    ap.add_argument("--helper-url", default=None)
    ap.add_argument("--model", default=None)
    ap.add_argument("--vocab", type=Path, default=None)
    ap.add_argument("--json", dest="json_out", type=Path, default=None)
    ap.add_argument("--limit", type=int, default=0, help="score only the first N samples")
    ap.add_argument("--no-tiebreak", action="store_true")
    args = ap.parse_args(argv)

    config = load_config()
    if args.helper_url or args.model:
        config = replace(config, helper=replace(
            config.helper,
            base_url=args.helper_url or config.helper.base_url,
            model=args.model or config.helper.model,
        ))
    vocab_path = args.vocab or default_cache_path()
    if not vocab_path.exists():
        print(f"no vocab at {vocab_path}; run bosun.extract --refresh-vocab first",
              file=sys.stderr)
        return 2
    vocab = load_vocab(vocab_path)

    from bosun.ledger.captures import default_captures_dir

    captures = args.captures if args.captures is not None else default_captures_dir()
    if args.kind == "boxes":
        from bosun.replay.boxes import run_boxes

        return run_boxes(args, config, vocab, captures, _git_sha())
    corpus = load_corpus(captures, args.fixtures, vocab)
    if args.limit:
        corpus = corpus[: args.limit]
    if not corpus:
        print("empty corpus: no confirmed captures and no fixture truth files", file=sys.stderr)
        return 2

    readers = [r.strip() for r in args.readers.split(",") if r.strip()]
    helper = None
    helper_line = "helper: not requested"
    if any(r in ("helper", "merged") for r in readers):
        from bosun.extract.helper.health import start_helper

        helper, status = start_helper(config, vocab)
        helper_line = status.line()
        if helper is None:
            readers = [r for r in readers if r == "ocr"]
            print(f"{helper_line} — scoring OCR only", file=sys.stderr)

    from bosun.extract.base import make_extractor
    from bosun.extract.helper.pipeline import read_capture, read_helper
    from bosun.extract.validate import validate_screen

    extractor = make_extractor(replace(config, extractor="local-ocr"), vocab)

    def run(reader: str, img):
        if reader == "ocr":
            screen = extractor.extract(img)
            validate_screen(screen, vocab)
            return screen
        if reader == "helper":
            # panel crops from OCR geometry, as in production (values blind)
            ocr_screen = extractor.extract(img)
            validate_screen(ocr_screen, vocab)
            screen = read_helper(img, ocr_screen, helper)
            validate_screen(screen, vocab)
            return screen
        return read_capture(img, extractor, vocab, helper,
                            helper_timeout_s=config.helper.timeout_s,
                            tiebreak=not args.no_tiebreak).screen

    results: dict[str, Score] = {r: Score() for r in readers}
    per_sample: list[dict] = []
    for sample in corpus:
        img = cv2.imread(str(sample.image))
        if img is None:
            for r in readers:
                results[r].errors.append(f"{sample.name}: unreadable image")
            continue
        row = {"sample": sample.name}
        for r in readers:
            t0 = time.perf_counter()
            try:
                screen = run(r, img)
            except Exception as e:
                results[r].errors.append(f"{sample.name}: {type(e).__name__}: {str(e)[:120]}")
                row[r] = "error"
                continue
            sc = score_screen(screen, sample.truth, time.perf_counter() - t0)
            results[r].add(sc)
            row[r] = sc.metrics()
            print(f"{sample.name:48s} {r:7s} {sc.seconds:5.1f}s rows {sc.rows_exact}/"
                  f"{sc.truth_rows} parasites {sc.parasites} confident-wrong {sc.confident_wrong}",
                  file=sys.stderr)
        per_sample.append(row)

    header = {
        "when": time.strftime("%Y-%m-%d %H:%M"),
        "git": _git_sha(),
        "prompt_version": PROMPT_VERSION,
        "helper": helper_line,
        "model": config.helper.model,
        "endpoint": config.helper.base_url,
        "samples": len(corpus),
    }
    print()
    print(f"replay {header['when']} · git {header['git']} · prompt {PROMPT_VERSION} · "
          f"{header['helper']}")
    print()
    print(markdown_table(results))
    for r, sc in results.items():
        for err in sc.errors[:10]:
            print(f"{r}: {err}", file=sys.stderr)
    if args.json_out:
        args.json_out.write_text(json.dumps({
            "header": header,
            "metrics": {r: sc.metrics() for r, sc in results.items()},
            "errors": {r: sc.errors for r, sc in results.items()},
            "per_sample": per_sample,
        }, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
