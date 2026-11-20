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
