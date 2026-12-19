"""The startup command (049): when it runs, what counts as failure,
and that only what Bosun started is ever stopped. Headless — a fake
process and clock stand in for the shell."""

from __future__ import annotations

import sys

import pytest

from bosun.startup import (
    ALREADY_UP,
    FAILED,
    OFF,
    RUNNING,
    STARTED,
    TIMEOUT,
    StartupProcess,
    bring_up,
)


class FakeProc:
    """A command whose exit code and the endpoint's answer are scripted
    per poll."""

    def __init__(self, command, *, codes=(None,), start_error=None, tail="boom"):
        self.command = command
        self.codes = list(codes)
        self.start_error = start_error
        self.started = 0
        self.stopped = 0
        self.log_path = "startup.log"
        self._tail = tail

    def start(self):
        if self.start_error:
            raise self.start_error
        self.started += 1

    def exit_code(self):
        return self.codes.pop(0) if len(self.codes) > 1 else self.codes[0]

    def alive(self):
        return self.started > 0 and self.codes[0] is None

    def stop(self):
        self.stopped += 1

    def tail(self):
        return self._tail


class Clock:
    def __init__(self):
        self.t = 0.0

    def __call__(self):
        return self.t

    def sleep(self, s):
        self.t += s


def run(command, is_up, proc=None, holder=None, wait_s=5.0):
    clock = Clock()
    made = []

    def factory(cmd):
        p = proc or FakeProc(cmd)
        made.append(p)
        return p

    holder = {} if holder is None else holder
    outcome = bring_up(command, wait_s, is_up, holder, process_factory=factory,
                       clock=clock, sleep=clock.sleep)
    return outcome, made, holder, clock


def answers_after(n):
    """An endpoint that starts answering on its n-th ask (0-based)."""
    calls = {"n": 0}

    def is_up():
        calls["n"] += 1
        return calls["n"] > n

    return is_up


def test_no_command_does_nothing():
    outcome, made, holder, _ = run("   ", lambda: False)
    assert outcome.state == OFF and not outcome.alert
    assert made == [] and holder == {}


def test_endpoint_already_up_runs_nothing_owns_nothing_and_says_so():
    outcome, made, holder, _ = run("ollama serve", lambda: True)
    assert outcome.state == ALREADY_UP and not outcome.alert
    assert made == [] and holder == {}  # nothing of ours to stop on quit
    assert "already answering" in outcome.message and "ollama serve" in outcome.message
    assert "will not stop it" in outcome.message


def test_retry_while_our_own_server_answers_is_not_someone_elses():
    ours = FakeProc("ollama serve")
    ours.started = 1
    outcome, made, holder, _ = run("ollama serve", lambda: True, holder={"process": ours})
    assert outcome.state == RUNNING and outcome.message == ""
    assert made == [] and holder["process"] is ours


def test_runs_the_command_and_waits_for_the_endpoint():
    outcome, made, holder, clock = run("ollama serve", answers_after(3))
    assert outcome.state == STARTED and not outcome.alert
    assert made[0].started == 1 and holder["process"] is made[0]
    assert clock.t > 0  # it waited rather than failing at once


def test_command_that_cannot_start_is_a_failure():
    proc = FakeProc("nope", start_error=FileNotFoundError("no such program"))
    outcome, _, holder, _ = run("nope", lambda: False, proc)
    assert outcome.state == FAILED and outcome.alert
    assert "could not be started" in outcome.message and "no such program" in outcome.message
    assert holder == {}


def test_error_exit_before_the_endpoint_answers_is_a_failure_with_the_output():
    proc = FakeProc("ollama serve", codes=[None, 3], tail="Error: address already in use")
    outcome, _, _, _ = run("ollama serve", lambda: False, proc)
    assert outcome.state == FAILED
    assert "code 3" in outcome.message and "address already in use" in outcome.message
    assert "startup.log" in outcome.message


def test_clean_exit_is_a_launcher_handing_off_not_a_failure():
    proc = FakeProc("start-model.cmd", codes=[0])
    outcome, _, _, _ = run("start-model.cmd", answers_after(4), proc)
    assert outcome.state == STARTED


def test_endpoint_never_answering_is_a_timeout():
    outcome, _, holder, clock = run("ollama serve", lambda: False, wait_s=3.0)
    assert outcome.state == TIMEOUT and outcome.alert
    assert "did not answer within 3 s" in outcome.message
    assert clock.t >= 3.0
    assert "process" in holder  # still ours: stopped on quit, reused by a retry


def test_retry_does_not_start_a_second_process_while_the_first_lives():
    first = FakeProc("ollama serve")
    first.started = 1
    holder = {"process": first}
    outcome, made, holder, _ = run("ollama serve", answers_after(2), holder=holder)
    assert outcome.state == STARTED
    assert made == [] and holder["process"] is first and first.started == 1


def test_retry_starts_anew_when_the_first_process_died():
    dead = FakeProc("ollama serve", codes=[1])
    dead.started = 1
    outcome, made, holder, _ = run("ollama serve", answers_after(2), holder={"process": dead})
    assert outcome.state == STARTED
    assert len(made) == 1 and holder["process"] is made[0]


@pytest.mark.skipif(sys.platform == "win32", reason="POSIX shell in the tools container")
def test_real_process_runs_logs_and_stops(tmp_path):
    log = tmp_path / "startup.log"
    proc = StartupProcess("echo hello-from-startup; sleep 30", log)
    proc.start()
    assert proc.alive() and proc.exit_code() is None
    for _ in range(50):
        if "hello-from-startup" in proc.tail():
            break
        import time

        time.sleep(0.05)
    assert "hello-from-startup" in proc.tail()
    assert log.read_text().startswith("$ echo hello-from-startup")
    proc.stop()
    assert not proc.alive()
    proc.stop()  # already gone: quiet


@pytest.mark.skipif(sys.platform == "win32", reason="POSIX shell in the tools container")
def test_real_failing_command_reports_its_exit_code(tmp_path):
    proc = StartupProcess("echo no-gpu >&2; exit 7", tmp_path / "startup.log")
    outcome = bring_up("x", 5.0, lambda: False, {}, process_factory=lambda _c: proc,
                       sleep=lambda _s: __import__("time").sleep(0.05))
    assert outcome.state == FAILED
    assert "code 7" in outcome.message and "no-gpu" in outcome.message


@pytest.mark.skipif(sys.platform == "win32", reason="POSIX shell in the tools container")
def test_the_command_line_is_not_written_to_the_app_log(tmp_path, caplog):
    # F-39: bosun.log gets posted; the command is whatever the player typed
    import logging

    proc = StartupProcess("true --api-key=SECRET-IN-THE-COMMAND", tmp_path / "startup.log")
    with caplog.at_level(logging.INFO, logger="bosun.startup"):
        proc.start()
        proc.stop()
    assert "startup command started" in caplog.text
    assert "SECRET-IN-THE-COMMAND" not in caplog.text


def test_the_helper_is_started_without_its_prompt_store_unless_the_player_set_it():
    # llama.cpp's server keeps every finished prompt in RAM (8 GB at most);
    # Bosun's tiles are never asked for twice, so the store only fills
    from bosun.startup import command_env

    env = command_env({"PATH": "x"})
    assert env == {"PATH": "x", "LLAMA_ARG_CACHE_RAM": "0"}
    assert command_env({"LLAMA_ARG_CACHE_RAM": "2048"})["LLAMA_ARG_CACHE_RAM"] == "2048"


def test_the_real_command_sees_that_setting(tmp_path, monkeypatch):
    import sys

    from bosun.startup import StartupProcess

    monkeypatch.delenv("LLAMA_ARG_CACHE_RAM", raising=False)
    out = tmp_path / "startup.log"
    proc = StartupProcess(
        f'"{sys.executable}" -c "import os; print(os.environ.get(\'LLAMA_ARG_CACHE_RAM\'))"', out)
    proc.start()
    proc._proc.wait(timeout=20)
    assert out.read_text(encoding="utf-8", errors="replace").strip().endswith("0")
