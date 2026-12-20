"""The startup command (feature 049): one shell line the player sets,
run at start to bring the vision helper up.

Loose integration stays loose — Bosun knows nothing about the runner
or the model; it runs the line, waits for the helper endpoint to
answer, and stops on quit what it started itself. A failure is
reported and never stops the app.

"What it started" is EVERYTHING the command spawned, not just the
command: `ollama run <model>` launches the Ollama app (which runs the
server) and exits, and that app is still Bosun's to stop. On Windows
the command runs inside a job object, so every descendant is tracked
and ends with the job — on quit, and also if Bosun dies. Elsewhere it
is a process group.

The command runs with the player's own rights, exactly as if typed in
a terminal, and comes only from their own config file. It never
touches the game process. Qt-free: the app wires it, tests drive it
with a fake process and clock.
"""

from __future__ import annotations

import logging
import os
import subprocess
import sys
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

log = logging.getLogger("bosun.startup")

POLL_S = 0.5
TAIL_LINES = 6

OFF = "off"  # no command set
ALREADY_UP = "already-up"  # someone else's server answered: nothing was run
RUNNING = "running"  # what Bosun started earlier still answers (a retry)
STARTED = "started"  # ran it, the endpoint answers now
FAILED = "failed"  # could not start, or exited with an error
TIMEOUT = "timeout"  # ran it, the endpoint never answered in time


def startup_log_path() -> Path:
    return Path(os.path.expanduser("~")) / ".bosun" / "startup.log"


@dataclass(frozen=True)
class Outcome:
    state: str
    message: str = ""

    @property
    def alert(self) -> bool:
        """Worth an error alert (the app carries on either way)."""
        return self.state in (FAILED, TIMEOUT)


class _Job:
    """A Windows job object holding the command and all it spawns.
    KILL_ON_JOB_CLOSE: the processes end when the handle closes — at
    stop(), and when Bosun itself goes away for any reason."""

    _CREATE_SUSPENDED = 0x4
    _KILL_ON_JOB_CLOSE = 0x2000
    _EXTENDED_LIMIT_INFORMATION = 9
    _BASIC_ACCOUNTING_INFORMATION = 1

    def __init__(self) -> None:
        import ctypes
        from ctypes import wintypes

        self._ctypes = ctypes
        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        k32.CreateJobObjectW.restype = wintypes.HANDLE
        k32.CreateJobObjectW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR]
        k32.SetInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int,
                                                ctypes.c_void_p, wintypes.DWORD]
        k32.QueryInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p,
                                                  wintypes.DWORD, ctypes.c_void_p]
        k32.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
        k32.TerminateJobObject.argtypes = [wintypes.HANDLE, wintypes.UINT]
        k32.CloseHandle.argtypes = [wintypes.HANDLE]
        self._k32 = k32

        class Basic(ctypes.Structure):
            _fields_ = [("PerProcessUserTimeLimit", ctypes.c_int64),
                        ("PerJobUserTimeLimit", ctypes.c_int64),
                        ("LimitFlags", wintypes.DWORD),
                        ("MinimumWorkingSetSize", ctypes.c_size_t),
                        ("MaximumWorkingSetSize", ctypes.c_size_t),
                        ("ActiveProcessLimit", wintypes.DWORD),
                        ("Affinity", ctypes.c_size_t),
                        ("PriorityClass", wintypes.DWORD),
                        ("SchedulingClass", wintypes.DWORD)]

        class IoCounters(ctypes.Structure):
            _fields_ = [(n, ctypes.c_uint64) for n in (
                "ReadOperationCount", "WriteOperationCount", "OtherOperationCount",
                "ReadTransferCount", "WriteTransferCount", "OtherTransferCount")]

        class Extended(ctypes.Structure):
            _fields_ = [("BasicLimitInformation", Basic),
                        ("IoInfo", IoCounters),
                        ("ProcessMemoryLimit", ctypes.c_size_t),
                        ("JobMemoryLimit", ctypes.c_size_t),
                        ("PeakProcessMemoryUsed", ctypes.c_size_t),
                        ("PeakJobMemoryUsed", ctypes.c_size_t)]

        class Accounting(ctypes.Structure):
            _fields_ = [("TotalUserTime", ctypes.c_int64),
                        ("TotalKernelTime", ctypes.c_int64),
                        ("ThisPeriodTotalUserTime", ctypes.c_int64),
                        ("ThisPeriodTotalKernelTime", ctypes.c_int64),
                        ("TotalPageFaultCount", wintypes.DWORD),
                        ("TotalProcesses", wintypes.DWORD),
                        ("ActiveProcesses", wintypes.DWORD),
                        ("TotalTerminatedProcesses", wintypes.DWORD)]

        self._accounting = Accounting
        self._handle = k32.CreateJobObjectW(None, None)
        if not self._handle:
            raise OSError(ctypes.get_last_error(), "CreateJobObject failed")
        info = Extended()
        info.BasicLimitInformation.LimitFlags = self._KILL_ON_JOB_CLOSE
        if not k32.SetInformationJobObject(self._handle, self._EXTENDED_LIMIT_INFORMATION,
                                           ctypes.byref(info), ctypes.sizeof(info)):
            err = ctypes.get_last_error()
            k32.CloseHandle(self._handle)
            raise OSError(err, "SetInformationJobObject failed")

    def adopt(self, proc: subprocess.Popen) -> None:
        """Put the (still suspended) process in the job, then let it run."""
        ok = self._k32.AssignProcessToJobObject(self._handle, int(proc._handle))  # type: ignore[attr-defined]
        err = self._ctypes.get_last_error()
        self._ctypes.WinDLL("ntdll").NtResumeProcess(int(proc._handle))  # type: ignore[attr-defined]
        if not ok:
            raise OSError(err, "AssignProcessToJobObject failed")

    def active(self) -> int:
        """Processes of the job still running."""
        if not self._handle:
            return 0
        info = self._accounting()
        ok = self._k32.QueryInformationJobObject(
            self._handle, self._BASIC_ACCOUNTING_INFORMATION, self._ctypes.byref(info),
            self._ctypes.sizeof(info), None)
        return int(info.ActiveProcesses) if ok else 0

    def kill(self) -> None:
        if self._handle:
            self._k32.TerminateJobObject(self._handle, 1)
            self._k32.CloseHandle(self._handle)
            self._handle = None


# What the command is started with, beside the player's own environment.
# llama.cpp's server (ollama runs one per model) keeps every finished
# prompt in RAM, up to 8 GB; each tile Bosun sends is a different image
# (about 180 MB kept apiece), so nothing is ever found again and the
# store only fills — measured 2026-12-19: 5.6 GB after a day's scans, on
# the day Windows ran out of memory beside the game. Off unless the
# player set it themselves. Another server ignores the name.
HELPER_ENV = {"LLAMA_ARG_CACHE_RAM": "0"}


def command_env(base: dict[str, str] | None = None) -> dict[str, str]:
    """The player's environment, with `HELPER_ENV` where they set nothing."""
    env = dict(os.environ if base is None else base)
    for name, value in HELPER_ENV.items():
        env.setdefault(name, value)
    return env


class StartupProcess:
    """The command as a child process: hidden, its output written to
    the startup log, and everything it spawns kept track of."""

    def __init__(self, command: str, log_path: Path | None = None):
        self.command = command
        self.log_path = log_path or startup_log_path()
        self._proc: subprocess.Popen | None = None
        self._job: _Job | None = None

    def start(self) -> None:
        """Raises OSError when the shell cannot run it at all."""
        self.log_path.parent.mkdir(parents=True, exist_ok=True)
        with open(self.log_path, "w", encoding="utf-8", errors="replace") as out:
            out.write(f"$ {self.command}\n")
            out.flush()
            kwargs: dict = {}
            if sys.platform == "win32":
                try:
                    self._job = _Job()
                except OSError as e:  # no job: the tree kill is the fallback
                    log.info("no job object for the startup command: %s", e)
                # no console window flashing over the game; started
                # suspended so it joins the job before it can spawn
                kwargs["creationflags"] = (
                    subprocess.CREATE_NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP
                    | (_Job._CREATE_SUSPENDED if self._job is not None else 0))
            else:
                kwargs["start_new_session"] = True
            self._proc = subprocess.Popen(  # noqa: S602 — the player's own line, by design
                self.command, shell=True, stdin=subprocess.DEVNULL, stdout=out,
                stderr=subprocess.STDOUT, cwd=os.path.expanduser("~"),
                env=command_env(), **kwargs,
            )
            if self._job is not None:
                try:
                    self._job.adopt(self._proc)
                except OSError as e:
                    log.info("startup command runs outside a job: %s", e)
                    self._job.kill()  # empty; frees the handle
                    self._job = None
        # the command line itself is not logged: it is whatever the player
        # typed (paths, sometimes a key), and the log gets posted
        log.info("startup command started (pid %s)", self._proc.pid)

    def exit_code(self) -> int | None:
        """The command's own exit code; None while it runs (or before
        it was started)."""
        return self._proc.poll() if self._proc is not None else None

    def alive(self) -> bool:
        """Is anything the command started still running? (The command
        itself may be long gone — a launcher that handed off.)"""
        if self._proc is None:
            return False
        if self._job is not None:
            return self._job.active() > 0
        return self._proc.poll() is None

    def stop(self) -> None:
        """Stop the command and everything it spawned; quiet when all
        of it is already gone. Only ever called on what Bosun started."""
        proc = self._proc
        if proc is None or not self.alive():
            return
        log.info("stopping what the startup command started (pid %s)", proc.pid)
        try:
            if self._job is not None:
                self._job.kill()
            elif sys.platform == "win32":
                subprocess.run(  # noqa: S603 — stock OS utility, fixed arguments
                    ["taskkill", "/PID", str(proc.pid), "/T", "/F"],  # noqa: S607
                    stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL, timeout=10, check=False,
                    creationflags=subprocess.CREATE_NO_WINDOW,
                )
            else:
                import signal

                os.killpg(proc.pid, signal.SIGTERM)
            proc.wait(timeout=5)
        except Exception as e:  # noqa: BLE001 — quitting must not hang on this
            log.info("startup command did not stop cleanly: %s", e)
            try:
                proc.kill()
            except Exception:  # noqa: BLE001
                pass

    def tail(self) -> str:
        """The last lines the command printed (for the alert)."""
        try:
            lines = self.log_path.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            return ""
        return "\n".join(line for line in lines[1:][-TAIL_LINES:] if line.strip())


def bring_up(
    command: str,
    wait_s: float,
    is_up: Callable[[], bool],
    holder: dict,
    *,
    process_factory: Callable[[str], StartupProcess] = StartupProcess,
    clock: Callable[[], float] = time.monotonic,
    sleep: Callable[[float], None] = time.sleep,
) -> Outcome:
    """Make sure the helper endpoint answers, running `command` if it
    does not. Blocking — call it from a worker thread.

    `holder["process"]` keeps the process Bosun started (for the stop
    on quit, and so a retry never starts a second one while the first
    is still alive).
    """
    command = command.strip()
    if not command:
        return Outcome(OFF)
    proc: StartupProcess | None = holder.get("process")
    if is_up():
        if proc is not None and proc.alive():
            return Outcome(RUNNING)
        # not ours: left alone, never stopped — and said, because the
        # player set a command and it did not run
        return Outcome(ALREADY_UP, (
            "A startup command is set, but the vision helper was already answering, "
            f"so the command was not run.\n\n{command}\n\n"
            "Bosun did not start that server and will not stop it when it quits."))
    if proc is None or not proc.alive():
        proc = process_factory(command)
        try:
            proc.start()
        except OSError as e:
            log.info("startup command could not be started: %s", e)
            return Outcome(FAILED, f"The startup command could not be started.\n\n{command}\n\n{e}")
        holder["process"] = proc
    deadline = clock() + wait_s
    while True:
        if is_up():
            return Outcome(STARTED)
        code = proc.exit_code()
        if code not in (None, 0):
            # a clean exit is a launcher handing off — keep waiting;
            # an error exit is the command telling us it failed
            log.info("startup command exited with code %s", code)
            return Outcome(FAILED, _describe(
                f"The startup command exited with an error (code {code}).", command, proc))
        if clock() >= deadline:
            log.info("the helper did not answer within %.0f s of the startup command", wait_s)
            return Outcome(TIMEOUT, _describe(
                f"The startup command ran, but the vision helper did not answer "
                f"within {wait_s:.0f} s.", command, proc))
        sleep(POLL_S)


def _describe(headline: str, command: str, proc: StartupProcess) -> str:
    tail = proc.tail()
    parts = [headline, command]
    if tail:
        parts.append(tail)
    parts.append(f"Full output: {proc.log_path}")
    return "\n\n".join(parts)
