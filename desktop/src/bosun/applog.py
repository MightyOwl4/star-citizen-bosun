"""The app's log file — ``~/.bosun/bosun.log``.

The exe is built ``--windowed``: there is no console, so a start that
fails before the window is up looks like *nothing happened* (the first
outside user, 2026-11-20: no config.json, exit code 2, no trace
anywhere). Everything the app would have said on a console goes here
instead — the startup line, every caught failure the scan log also
shows, every uncaught exception on any thread, Qt's own messages — and
a failure before the window exists gets a plain OS message box that
names this file. Rotates at 1 MB, three old files kept.

Players are asked to post this file when something goes wrong, so it
is written for strangers' eyes (F-39): the HTTP library's own request
lines (every URL, the account id in most of them) are not recorded,
and every line passes `scrub` on its way to the file — the home folder
reads `~` (its name is the Windows user name) and the signed-in
account's id reads `<account>`, also inside an error text or a
traceback that quotes a URL.
"""

from __future__ import annotations

import logging
import logging.handlers
import os
import platform
import re
import sys
import threading
from pathlib import Path

LOG_NAME = "bosun.log"
_HANDLER_NAME = "bosun-file"
_MAX_BYTES = 1_000_000
_BACKUPS = 3

log = logging.getLogger("bosun")

# httpx logs "HTTP Request: GET <full url> …" at INFO for every call;
# httpcore is its transport. Warnings and errors of both still land.
_QUIET = ("httpx", "httpcore")
_redactions: dict[str, str] = {}  # a value that must not be written → what is written
_redact_lock = threading.Lock()


def redact(value: str, shown: str) -> None:
    """From now on `value` is written to the log as `shown`."""
    if value and len(value) >= 8:  # never a fragment short enough to eat ordinary words
        with _redact_lock:
            _redactions[value] = shown


def _home_pattern() -> re.Pattern[str] | None:
    """The home folder, however its separators are written (`\\`, `/`,
    doubled in a repr). None for a home too short to be told from an
    ordinary path (`/`)."""
    home = os.path.expanduser("~")
    parts = [p for p in re.split(r"[\\/]+", home) if p]
    if len(parts) < 2 and not (parts and home.startswith("/")):
        return None
    head = r"[\\/]+" if home.startswith(("/", "\\")) else ""
    return re.compile(head + r"[\\/]+".join(re.escape(p) for p in parts) + r"(?![\w.-])",
                      re.IGNORECASE if os.name == "nt" else 0)


def scrub(text: str) -> str:
    """`text` as it may be written: the home folder as `~`, every
    redacted value as its stand-in."""
    pattern = _home_pattern()
    if pattern is not None:
        text = pattern.sub("~", text)
    with _redact_lock:
        pairs = list(_redactions.items())
    for value, shown in pairs:
        text = text.replace(value, shown)
    return text


class _Scrubbed(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        return scrub(super().format(record))


def log_path() -> Path:
    return Path(os.path.expanduser("~")) / ".bosun" / LOG_NAME


def setup_logging(path: Path | None = None) -> Path:
    """Attach the rotating file handler to the root logger (once) and
    route uncaught exceptions — main thread and worker threads — into
    it. Returns the file's path."""
    path = path or log_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    root = logging.getLogger()
    root.setLevel(logging.INFO)
    for name in _QUIET:
        logging.getLogger(name).setLevel(logging.WARNING)
    for h in root.handlers:
        if h.get_name() == _HANDLER_NAME:
            return path  # a second call adds no second copy of every line
    handler = logging.handlers.RotatingFileHandler(
        path, maxBytes=_MAX_BYTES, backupCount=_BACKUPS, encoding="utf-8"
    )
    handler.set_name(_HANDLER_NAME)
    handler.setFormatter(
        _Scrubbed("%(asctime)s %(levelname)-8s %(name)s: %(message)s")
    )
    root.addHandler(handler)
    # PyQt6 aborts the process on an exception in a slot only while
    # sys.excepthook is the stock one — ours logs it and the app lives
    sys.excepthook = _excepthook
    threading.excepthook = _thread_excepthook
    return path


def teardown_logging() -> None:
    """Detach the file handler (tests; a re-run in one process)."""
    root = logging.getLogger()
    for h in list(root.handlers):
        if h.get_name() == _HANDLER_NAME:
            root.removeHandler(h)
            h.close()
    for name in _QUIET:
        logging.getLogger(name).setLevel(logging.NOTSET)
    with _redact_lock:
        _redactions.clear()
    sys.excepthook = sys.__excepthook__
    threading.excepthook = threading.__excepthook__


def log_startup(version: str, config_path: Path) -> None:
    log.info(
        "bosun %s starting — python %s · %s · frozen=%s · %s",
        version,
        platform.python_version(),
        platform.platform(),
        bool(getattr(sys, "frozen", False)),
        sys.executable,
    )
    log.info("config %s (%s)", config_path, "present" if config_path.exists() else "absent")


def show_fatal(message: str) -> None:
    """A failure before (or instead of) the window: log it and put a
    plain OS message box on screen, without needing Qt to have
    imported. The box names the log file."""
    log.critical("fatal: %s", message.replace("\n", " "))
    text = f"{message}\n\nDetails: {log_path()}"
    if sys.platform == "win32":
        try:
            import ctypes

            ctypes.windll.user32.MessageBoxW(None, text, "Bosun could not start", 0x10)  # type: ignore[attr-defined]
            return
        except Exception:  # no user32? fall through to stderr
            pass
    print(text, file=sys.stderr)


def _excepthook(exc_type, exc, tb) -> None:
    log.critical("uncaught exception", exc_info=(exc_type, exc, tb))
    sys.__excepthook__(exc_type, exc, tb)


def _thread_excepthook(args: threading.ExceptHookArgs) -> None:
    name = args.thread.name if args.thread is not None else "?"
    log.critical(
        "uncaught exception in thread %s",
        name,
        exc_info=(args.exc_type, args.exc_value, args.exc_traceback),
    )
