"""`python -m bosun` / the frozen exe. The log file is attached before
the first heavy import: a failing import (a DLL the machine lacks, a
broken install) is the kind of start that otherwise leaves no trace in
a --windowed build."""

import logging

from bosun.applog import setup_logging, show_fatal


def run() -> int:
    setup_logging()
    try:
        from bosun.app import main

        return main()
    except Exception as e:  # noqa: BLE001 — the last line of defence, by design
        logging.getLogger("bosun").exception("the app died before its window was up")
        show_fatal(f"Bosun could not start.\n\n{type(e).__name__}: {str(e)[:300]}")
        return 1


if __name__ == "__main__":
    raise SystemExit(run())
