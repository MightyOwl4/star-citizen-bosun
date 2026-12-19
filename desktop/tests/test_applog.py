"""bosun.log: the windowed exe's only voice before the window is up."""

from __future__ import annotations

import logging
import sys
import threading

import pytest

from bosun import applog


@pytest.fixture
def logfile(tmp_path):
    path = applog.setup_logging(tmp_path / "bosun.log")
    yield path
    applog.teardown_logging()


def test_setup_writes_the_file_and_installs_once(logfile):
    applog.setup_logging(logfile)  # a second call: still one handler
    root = logging.getLogger()
    assert [h.get_name() for h in root.handlers].count("bosun-file") == 1
    logging.getLogger("bosun.test").info("hello")
    assert "INFO     bosun.test: hello" in logfile.read_text(encoding="utf-8")


def test_startup_line_names_version_and_config(logfile, tmp_path):
    applog.log_startup("0.3.2", tmp_path / "config.json")
    text = logfile.read_text(encoding="utf-8")
    assert "bosun 0.3.2 starting" in text
    assert "config.json (absent)" in text


def test_uncaught_exceptions_land_in_the_file(logfile, capsys):
    assert sys.excepthook is applog._excepthook
    try:
        raise RuntimeError("boom on main")
    except RuntimeError:
        sys.excepthook(*sys.exc_info())
    # worker threads too: the capture and sweep readers run on them
    t = threading.Thread(target=lambda: 1 / 0, name="bosun-test")
    t.start()
    t.join()
    text = logfile.read_text(encoding="utf-8")
    assert "uncaught exception" in text and "boom on main" in text
    assert "uncaught exception in thread bosun-test" in text
    assert "ZeroDivisionError" in text
    capsys.readouterr()  # the stock hook still prints the main one


def test_show_fatal_logs_and_names_the_log(logfile, capsys, monkeypatch):
    monkeypatch.setattr(sys, "platform", "linux")  # stderr path, no message box
    applog.show_fatal("no server\nconfigured")
    assert "fatal: no server configured" in logfile.read_text(encoding="utf-8")
    err = capsys.readouterr().err
    assert "no server\nconfigured" in err and "Details:" in err and "bosun.log" in err


def test_teardown_restores_the_hooks(tmp_path):
    applog.setup_logging(tmp_path / "bosun.log")
    applog.teardown_logging()
    assert sys.excepthook is sys.__excepthook__
    assert all(h.get_name() != "bosun-file" for h in logging.getLogger().handlers)


# ---- F-39: a log fit to be posted ---------------------------------------------

ACCOUNT = "3f2b8c1e-7a44-4d0b-9c51-0e6d2a9b7f13"


def test_request_urls_are_not_recorded(logfile):
    # httpx logs every request at INFO, the full URL with it
    logging.getLogger("httpx").info(
        'HTTP Request: GET https://x.supabase.co/rest/v1/stock?user_id=eq.%s "HTTP/1.1 200 OK"',
        ACCOUNT)
    logging.getLogger("httpcore").info("connect_tcp.started host='x.supabase.co'")
    logging.getLogger("httpx").warning("a warning still lands")
    text = logfile.read_text(encoding="utf-8")
    assert "HTTP Request" not in text and ACCOUNT not in text and "connect_tcp" not in text
    assert "a warning still lands" in text


def test_the_account_id_and_the_home_folder_are_masked(logfile, monkeypatch, capsys):
    monkeypatch.setenv("HOME", "/home/somebody")
    monkeypatch.setenv("USERPROFILE", "/home/somebody")
    applog.redact(ACCOUNT, "<account>")
    log = logging.getLogger("bosun.test")
    log.info("push failed: 400 for url 'https://x.test/rest/v1/stock?user_id=eq.%s'", ACCOUNT)
    log.info("config %s", "/home/somebody/.bosun/config.json")
    log.info("not the home: /home/somebodyelse/x and /home/somebody.bak")
    try:
        raise RuntimeError(f"row of {ACCOUNT} in /home/somebody/.bosun/ledger.sqlite")
    except RuntimeError:
        log.exception("uncaught")  # the traceback is scrubbed too
    text = logfile.read_text(encoding="utf-8")
    assert ACCOUNT not in text and text.count("<account>") >= 2
    assert "config ~/.bosun/config.json" in text
    assert "/home/somebodyelse/x and /home/somebody.bak" in text
    assert "/home/somebody/" not in text
    assert "row of <account> in ~/.bosun/ledger.sqlite" in text


def test_scrub_knows_windows_spellings_of_the_home_folder(monkeypatch):
    monkeypatch.setattr(applog.os.path, "expanduser", lambda _p: "C:\\Users\\Some Body")
    monkeypatch.setattr(applog.os, "name", "nt")
    for spelled in ("C:\\Users\\Some Body\\.bosun\\bosun.log",
                    "c:/users/some body/.bosun/bosun.log",
                    "C:\\\\Users\\\\Some Body\\\\.bosun\\\\bosun.log"):
        out = applog.scrub(f"exe {spelled}")
        assert out.startswith("exe ~") and "Some Body" not in out and "some body" not in out
    assert applog.scrub("C:\\Users\\Some Body2\\x") == "C:\\Users\\Some Body2\\x"


def test_short_values_are_not_redacted(logfile):
    applog.redact("u-1", "<account>")  # would eat ordinary words
    applog.redact("", "<account>")
    assert applog.scrub("menu-1 and u-1") == "menu-1 and u-1"


def test_teardown_also_forgets_the_redactions(tmp_path):
    applog.setup_logging(tmp_path / "bosun.log")
    applog.redact(ACCOUNT, "<account>")
    assert logging.getLogger("httpx").level == logging.WARNING
    applog.teardown_logging()
    assert applog.scrub(ACCOUNT) == ACCOUNT
    assert logging.getLogger("httpx").level == logging.NOTSET
