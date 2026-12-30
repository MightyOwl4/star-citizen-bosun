"""OCR runtimes — the only module that touches RapidOCR / tesseract."""

from __future__ import annotations

import logging
import os
import subprocess
import sys
import threading
from contextlib import contextmanager
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np

from bosun.extract.models import Quad, WordBox

log = logging.getLogger("bosun.ocr")

# The hard rule (ARCHITECTURE.md, RESEARCH.md): OCR is a short burst on
# capped threads — the CPU is the game's too. RapidOCR runs on this many
# onnxruntime threads (its default is every core); BOSUN_OCR_THREADS
# overrides it for a measurement. Tesseract reads one line: one thread.
OCR_THREADS = 2
TESSERACT_THREADS = 1
TESSERACT_TIMEOUT_S = 20.0  # a read that hangs is given up, with tesseract, for the session
# Win32 process creation flags (subprocess names them on Windows only)
BELOW_NORMAL_PRIORITY_CLASS = 0x00004000
NORMAL_PRIORITY_CLASS = 0x00000020
ABOVE_NORMAL_PRIORITY_CLASS = 0x00008000
CREATE_NO_WINDOW = 0x08000000

# The player's setting "OCR priority" (config `ocr.priority`): how a read
# stands against everything else on the machine, the game included.
# "high" is above normal, not Windows' own "high" class — that one can
# starve the mouse and keyboard, and above normal already goes first
# against a game running at normal.
PRIORITY_CLASS = {
    "low": BELOW_NORMAL_PRIORITY_CLASS,
    "normal": NORMAL_PRIORITY_CLASS,
    "high": ABOVE_NORMAL_PRIORITY_CLASS,
}
_priority = "normal"
_burst_lock = threading.Lock()
_bursts = 0


def set_priority(name: str) -> str:
    """Take the setting (an unknown word is "normal"); returns what holds."""
    global _priority
    _priority = name if name in PRIORITY_CLASS else "normal"
    return _priority


def _set_process_class(cls: int) -> None:
    """Bosun's own priority class. Windows only; a refusal is not an error —
    the read then runs as it always did."""
    if os.name != "nt":
        return
    try:
        import ctypes

        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        k32.GetCurrentProcess.restype = ctypes.c_void_p
        k32.SetPriorityClass.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
        k32.SetPriorityClass(k32.GetCurrentProcess(), cls)
    except (OSError, AttributeError):
        pass


@contextmanager
def read_burst():
    """The priority setting, for as long as a read runs and no longer: the
    whole process moves (onnxruntime's threads are not ours to move one by
    one, and a lone low thread holding the interpreter lock would stall
    the keyboard hook), and goes back to normal when the last read that
    is running ends. Two reads may overlap — a refinery read and a box."""
    global _bursts
    cls = PRIORITY_CLASS[_priority]
    if cls == NORMAL_PRIORITY_CLASS:
        yield
        return
    with _burst_lock:
        _bursts += 1
        if _bursts == 1:
            _set_process_class(cls)
    try:
        yield
    finally:
        with _burst_lock:
            _bursts -= 1
            if _bursts == 0:
                _set_process_class(NORMAL_PRIORITY_CLASS)


def _norm(folder: str) -> str:
    return os.path.normcase(os.path.realpath(folder))


def _own_folders() -> set[str]:
    """Where a planted `tesseract.exe` would sit: the working folder and
    the folder of Bosun's own exe (typically Downloads) — the two places
    Windows looks FIRST when a program is started by its bare name. They
    are never searched, also when they are on the PATH."""
    exe = sys.executable or ""
    folders = {os.getcwd(), os.path.dirname(os.path.abspath(exe)),
               os.path.dirname(os.path.realpath(exe))}
    unpacked = getattr(sys, "_MEIPASS", None)  # a one-file build's temp folder
    if unpacked:
        folders.add(unpacked)
    return {_norm(f) for f in folders if f}


def _search_folders(windows: bool) -> list[str]:
    """The PATH's folders, absolute ones only (an empty or relative
    entry is the working folder under another name), then the installer's
    default folder: the UB Mannheim installer and winget never touch
    PATH — the owner's own machine ran without the second opinion for
    four months that way."""
    folders = []
    for entry in os.environ.get("PATH", "").split(os.pathsep):
        entry = entry.strip().strip('"')
        if not entry or not os.path.isabs(entry):
            continue
        if windows and not os.path.splitdrive(entry)[0]:
            continue  # `\tools`: relative to the current drive
        folders.append(entry)
    if windows:
        folders.append(str(Path(os.environ.get("ProgramFiles", r"C:\Program Files"))
                           / "Tesseract-OCR"))
    return folders


def tesseract_path() -> str | None:
    """The optional tesseract binary as a FULL path, or None. Bosun
    starts it by that path and never by its bare name: a bare name makes
    Windows look beside `bosun.exe` and in the working folder first, and
    whatever is called tesseract.exe there would be run. Those two
    folders are left out of the search altogether."""
    windows = os.name == "nt"
    name = "tesseract.exe" if windows else "tesseract"
    own = _own_folders()
    for folder in _search_folders(windows):
        try:
            if _norm(folder) in own:
                continue
            candidate = os.path.join(folder, name)
            if os.path.isfile(candidate) and (windows or os.access(candidate, os.X_OK)):
                return os.path.abspath(candidate)
        except OSError:
            continue
    return None


def _background_spawn(windows: bool) -> dict:
    """How the tesseract child is started: one thread, and on Windows at
    the priority the player set, without a console window."""
    kwargs: dict = {"env": {**os.environ, "OMP_THREAD_LIMIT": str(TESSERACT_THREADS)}}
    if windows:
        kwargs["creationflags"] = PRIORITY_CLASS[_priority] | CREATE_NO_WINDOW
    return kwargs


def tesseract_read(binary: np.ndarray, whitelist: str, run=None) -> str | None:
    """One PSM-7 read of a binarized line through the tesseract binary,
    the image on its stdin and the text from its stdout (no temp files).
    None when there is no tesseract or it could not be run — the caller
    then stops asking for the session."""
    cmd = tesseract_path()
    if cmd is None:
        return None
    ok, png = cv2.imencode(".png", binary)
    if not ok:
        return ""
    try:
        done = (run or subprocess.run)(
            [cmd, "stdin", "stdout", "--psm", "7", "-c", f"tessedit_char_whitelist={whitelist}"],
            input=png.tobytes(), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            timeout=TESSERACT_TIMEOUT_S, check=False,
            cwd=os.path.dirname(cmd),  # its own folder, not ours
            **_background_spawn(os.name == "nt"),
        )
    except (OSError, subprocess.SubprocessError) as e:
        log.warning("tesseract could not be run (%s): digits get the zoomed OCR look instead",
                    type(e).__name__)
        return None
    if done.returncode != 0:
        log.warning("tesseract exited with %s: digits get the zoomed OCR look instead",
                    done.returncode)
        return None
    return done.stdout.decode("utf-8", "replace").strip()


def ocr_threads() -> int:
    """onnxruntime threads for RapidOCR: OCR_THREADS, or BOSUN_OCR_THREADS
    when it is a positive number; never more than the machine has
    (RapidOCR ignores a figure above that and takes every core)."""
    try:
        wanted = int(os.environ.get("BOSUN_OCR_THREADS", ""))
    except ValueError:
        wanted = 0
    return max(1, min(wanted if wanted > 0 else OCR_THREADS, os.cpu_count() or 1))


def extractor_status(extractor: str) -> str:
    """The window's and tray's extractor line, with the second opinion's
    presence spelled out for the one extractor that uses it."""
    if extractor != "local-ocr":
        return extractor
    return f"{extractor} · tesseract {'found' if tesseract_path() else 'not found'}"


@lru_cache(maxsize=1)
def _rapidocr():
    from rapidocr_onnxruntime import RapidOCR

    # bounded side lengths keep bursts short while preserving small text;
    # capped threads keep the burst off the cores the game runs on
    return RapidOCR(det_limit_side_len=2600, det_limit_type="max",
                    intra_op_num_threads=ocr_threads(), inter_op_num_threads=1)


def run_rapidocr(img_bgr: np.ndarray, upright: bool = False) -> list[WordBox]:
    """`upright` says the text is known to stand the right way up: the
    direction classifier is skipped, so it cannot turn a short word over
    (field, 2026-12-29: a quality chip `681` came back as `189`, the
    stack chip `X1` as `LX`)."""
    with read_burst():
        result, _elapse = _rapidocr()(img_bgr, use_cls=not upright)
    words: list[WordBox] = []
    for entry in result or []:
        box, text, score = entry
        quad: Quad = tuple((float(p[0]), float(p[1])) for p in box)  # type: ignore[assignment]
        if text and text.strip():
            words.append(WordBox(text=text.strip(), conf=float(score), quad=quad))
    return words


_tesseract_available: bool | None = None


def reread_digits(img_bgr: np.ndarray, bbox: Quad, kind: str = "int") -> tuple[str, float]:
    """Targeted tesseract re-read of a numeric cell: crop, binarize,
    upscale, PSM 7 with a whitelist. Cheap and strong on single lines.
    OPTIONAL: the host may lack the tesseract binary (the dev container
    bundles it) — then this second opinion silently sits out."""
    global _tesseract_available
    xs = [p[0] for p in bbox]
    ys = [p[1] for p in bbox]
    pad = 4
    x0, x1 = max(0, int(min(xs)) - pad), min(img_bgr.shape[1], int(max(xs)) + pad)
    y0, y1 = max(0, int(min(ys)) - pad), min(img_bgr.shape[0], int(max(ys)) + pad)
    if x1 - x0 < 3 or y1 - y0 < 3:
        return "", 0.0
    gray = cv2.cvtColor(img_bgr[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY)
    whitelist = {"int": "0123456789", "decimal": "0123456789.", "time": "0123456789hms "}[kind]
    if _tesseract_available is not False:
        crop = cv2.resize(gray, None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC)
        _, binary = cv2.threshold(crop, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        # (the whitelist as one argument, without the trailing blank of
        # the time set: what reached tesseract before, too)
        text = tesseract_read(binary, whitelist.strip())
        _tesseract_available = text is not None
        if text:
            return text, 0.9
    # tesseract absent OR blank (thin lone digits routinely defeat its
    # binarized pass) — rapidocr over a 6x zoom is the second chance;
    # measured on the MIC-L5 order digit: tesseract 0/4 PSMs, rapidocr
    # reads it at conf 0.83
    crop = cv2.resize(gray, None, fx=6, fy=6, interpolation=cv2.INTER_CUBIC)
    words = run_rapidocr(cv2.cvtColor(crop, cv2.COLOR_GRAY2BGR))
    raw = "".join(w.text for w in sorted(words, key=lambda w: w.left))
    if kind in ("int", "decimal"):
        # lone thin glyphs come back as lookalike letters — repair them
        raw = raw.translate(str.maketrans("OoIl|SZBGqA", "00111528694"))
    text = "".join(ch for ch in raw if ch in whitelist)
    return text, (0.75 if text else 0.0)
