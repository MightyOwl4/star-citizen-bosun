import os
import subprocess

import cv2
import numpy as np
import pytest

from bosun.extract.local_ocr import engine


def test_reread_digits_without_tesseract_falls_back_to_rapidocr(monkeypatch):
    # hosts without the tesseract binary used to lose the whole
    # second-opinion layer — rapidocr on the zoomed crop steps in
    monkeypatch.setattr(engine, "_tesseract_available", False)
    img = np.zeros((60, 160, 3), dtype=np.uint8)
    cv2.putText(img, "42", (30, 45), cv2.FONT_HERSHEY_SIMPLEX, 1.2,
                (255, 255, 255), 2, cv2.LINE_AA)
    bbox = ((20.0, 10.0), (140.0, 10.0), (140.0, 55.0), (20.0, 55.0))
    text, conf = engine.reread_digits(img, bbox, "int")
    assert text == "42"
    assert 0 < conf < 0.9  # weaker than a true tesseract second opinion


def _fake_tesseract(folder):
    folder.mkdir(parents=True, exist_ok=True)
    exe = folder / "tesseract"
    exe.write_text("#!/bin/sh\n")
    exe.chmod(0o755)
    return exe


def test_tesseract_is_found_on_the_path_as_a_full_path(monkeypatch, tmp_path):
    tools = _fake_tesseract(tmp_path / "tools")
    monkeypatch.setenv("PATH", os.pathsep.join([str(tmp_path / "empty"), str(tools.parent)]))
    found = engine.tesseract_path()
    assert found == str(tools) and os.path.isabs(found)
    # nowhere: None (it stays optional)
    monkeypatch.setenv("PATH", str(tmp_path / "empty"))
    assert engine.tesseract_path() is None


def test_a_tesseract_beside_the_exe_or_in_the_working_folder_is_never_taken(
        monkeypatch, tmp_path):
    # F-36: a tesseract.exe dropped beside bosun.exe (Downloads) or into
    # the folder Bosun was started from must not be run — not even when
    # that folder is on the PATH, or the PATH has a relative or empty entry
    beside = _fake_tesseract(tmp_path / "Downloads")
    cwd = _fake_tesseract(tmp_path / "cwd")
    real = _fake_tesseract(tmp_path / "Tesseract-OCR")
    monkeypatch.setattr(engine.sys, "executable", str(beside.parent / "bosun"))
    monkeypatch.chdir(cwd.parent)
    planted = ["", ".", "cwd", str(cwd.parent), str(beside.parent)]
    monkeypatch.setenv("PATH", os.pathsep.join(planted))
    assert engine.tesseract_path() is None
    monkeypatch.setenv("PATH", os.pathsep.join([*planted, str(real.parent)]))
    assert engine.tesseract_path() == str(real)
    # a one-file build's own unpack folder is not searched either
    monkeypatch.setattr(engine.sys, "_MEIPASS", str(real.parent), raising=False)
    assert engine.tesseract_path() is None


def test_the_installers_default_folder_is_looked_in_last_on_windows(monkeypatch, tmp_path):
    # the UB Mannheim installer and winget never edit PATH
    monkeypatch.setenv("PATH", "")
    monkeypatch.setenv("ProgramFiles", str(tmp_path))
    assert engine._search_folders(windows=True) == [str(tmp_path / "Tesseract-OCR")]
    assert engine._search_folders(windows=False) == []


def _binary():
    return np.full((30, 60), 255, dtype=np.uint8)


def test_tesseract_is_started_by_full_path_low_and_on_one_thread(monkeypatch, tmp_path):
    exe = _fake_tesseract(tmp_path / "tools")
    monkeypatch.setenv("PATH", str(exe.parent))
    calls = []

    def run(argv, **kwargs):
        calls.append((argv, kwargs))
        return subprocess.CompletedProcess(argv, 0, stdout=b" 42\r\n\x0c")

    assert engine.tesseract_read(_binary(), "0123456789", run=run) == "42"
    (argv, kwargs), = calls
    assert argv[0] == str(exe) and os.path.isabs(argv[0])  # never the bare name
    assert argv[1:] == ["stdin", "stdout", "--psm", "7", "-c",
                        "tessedit_char_whitelist=0123456789"]
    assert kwargs["input"][:4] == b"\x89PNG" and "shell" not in kwargs
    assert kwargs["cwd"] == str(exe.parent)
    assert kwargs["env"]["OMP_THREAD_LIMIT"] == "1"  # F-38: capped threads
    assert kwargs["timeout"] == engine.TESSERACT_TIMEOUT_S
    # no console window where Windows is, and the priority the player set
    monkeypatch.setattr(engine, "_priority", "low")
    flags = engine._background_spawn(windows=True)["creationflags"]
    assert flags & engine.BELOW_NORMAL_PRIORITY_CLASS and flags & engine.CREATE_NO_WINDOW
    assert engine.BELOW_NORMAL_PRIORITY_CLASS == 0x4000
    assert "creationflags" not in engine._background_spawn(windows=False)


def test_tesseract_starts_at_the_priority_the_player_set(monkeypatch):
    for name, cls in (("low", 0x4000), ("normal", 0x20), ("high", 0x8000)):
        monkeypatch.setattr(engine, "_priority", name)
        flags = engine._background_spawn(windows=True)["creationflags"]
        assert flags == cls | engine.CREATE_NO_WINDOW


def test_an_unknown_priority_is_normal(monkeypatch):
    monkeypatch.setattr(engine, "_priority", "high")
    assert engine.set_priority("realtime") == "normal"
    assert engine.set_priority("high") == "high"
    engine.set_priority("normal")


def test_a_read_moves_the_process_and_puts_it_back(monkeypatch):
    moves = []
    monkeypatch.setattr(engine, "_set_process_class", moves.append)
    monkeypatch.setattr(engine, "_priority", "high")
    with engine.read_burst():
        with engine.read_burst():  # a second read overlapping the first
            assert moves == [engine.ABOVE_NORMAL_PRIORITY_CLASS]
        assert moves == [engine.ABOVE_NORMAL_PRIORITY_CLASS]  # the first still runs
    assert moves == [engine.ABOVE_NORMAL_PRIORITY_CLASS, engine.NORMAL_PRIORITY_CLASS]

    moves.clear()
    monkeypatch.setattr(engine, "_priority", "low")
    try:
        with engine.read_burst():
            raise RuntimeError("the read failed")
    except RuntimeError:
        pass
    assert moves == [engine.BELOW_NORMAL_PRIORITY_CLASS, engine.NORMAL_PRIORITY_CLASS]

    moves.clear()
    monkeypatch.setattr(engine, "_priority", "normal")
    with engine.read_burst():
        pass
    assert moves == []  # normal: nothing is touched at all


def test_rapidocr_reads_inside_the_burst(monkeypatch):
    moves = []
    monkeypatch.setattr(engine, "_set_process_class", moves.append)
    monkeypatch.setattr(engine, "_priority", "high")
    seen = []

    def fake(img, use_cls=True):
        seen.append(list(moves))
        return [], None

    monkeypatch.setattr(engine, "_rapidocr", lambda: fake)
    assert engine.run_rapidocr(np.zeros((4, 4, 3), dtype=np.uint8)) == []
    assert seen == [[engine.ABOVE_NORMAL_PRIORITY_CLASS]]
    assert moves[-1] == engine.NORMAL_PRIORITY_CLASS


def test_without_a_resolved_tesseract_nothing_is_started(monkeypatch, tmp_path):
    # tesseract stays optional — and absent, no process is tried at all
    # (a bare-name start is what would find a planted one)
    monkeypatch.setenv("PATH", str(tmp_path))
    monkeypatch.setattr(engine, "_tesseract_available", None)

    def no_run(*a, **k):
        raise AssertionError("a process was started")

    monkeypatch.setattr(engine.subprocess, "run", no_run)
    assert engine.tesseract_read(_binary(), "0123456789") is None
    img = np.zeros((60, 160, 3), dtype=np.uint8)
    cv2.putText(img, "42", (30, 45), cv2.FONT_HERSHEY_SIMPLEX, 1.2,
                (255, 255, 255), 2, cv2.LINE_AA)
    bbox = ((20.0, 10.0), (140.0, 10.0), (140.0, 55.0), (20.0, 55.0))
    assert engine.reread_digits(img, bbox, "int")[0] == "42"  # the zoomed OCR look
    assert engine._tesseract_available is False


@pytest.mark.parametrize("failure", [
    OSError("not a program"),
    subprocess.TimeoutExpired("tesseract", 20),
    1,  # a non-zero exit
])
def test_a_tesseract_that_fails_sits_out(monkeypatch, tmp_path, failure):
    exe = _fake_tesseract(tmp_path / "tools")
    monkeypatch.setenv("PATH", str(exe.parent))

    def run(argv, **kwargs):
        if isinstance(failure, Exception):
            raise failure
        return subprocess.CompletedProcess(argv, failure, stdout=b"")

    assert engine.tesseract_read(_binary(), "0123456789", run=run) is None


def test_the_real_tesseract_reads_digits_from_stdin(monkeypatch):
    # the dev container bundles tesseract; elsewhere this sits out
    if engine.tesseract_path() is None:
        pytest.skip("no tesseract here")
    monkeypatch.setattr(engine, "_tesseract_available", None)
    img = np.zeros((60, 160, 3), dtype=np.uint8)
    cv2.putText(img, "42", (30, 45), cv2.FONT_HERSHEY_SIMPLEX, 1.2,
                (255, 255, 255), 2, cv2.LINE_AA)
    bbox = ((20.0, 10.0), (140.0, 10.0), (140.0, 55.0), (20.0, 55.0))
    assert engine.reread_digits(img, bbox, "int") == ("42", 0.9)
    assert engine._tesseract_available is True


def test_ocr_runs_on_capped_threads(monkeypatch):
    # F-38: RapidOCR's default is every core
    monkeypatch.delenv("BOSUN_OCR_THREADS", raising=False)
    monkeypatch.setattr(engine.os, "cpu_count", lambda: 16)
    assert engine.ocr_threads() == engine.OCR_THREADS == 2
    monkeypatch.setenv("BOSUN_OCR_THREADS", "4")
    assert engine.ocr_threads() == 4
    for junk in ("0", "-3", "many", ""):
        monkeypatch.setenv("BOSUN_OCR_THREADS", junk)
        assert engine.ocr_threads() == 2
    monkeypatch.setenv("BOSUN_OCR_THREADS", "64")
    assert engine.ocr_threads() == 16  # above the machine's count RapidOCR would take them all
    monkeypatch.setattr(engine.os, "cpu_count", lambda: 1)
    assert engine.ocr_threads() == 1


def test_the_ocr_sessions_carry_the_thread_cap():
    engine._rapidocr.cache_clear()
    ocr = engine._rapidocr()
    for part in (ocr.text_det, ocr.text_cls, ocr.text_rec):
        # RapidOCR 1.4 keeps its onnxruntime wrapper as `infer` or `session`
        wrapper = getattr(part, "infer", None) or part.session
        options = wrapper.session.get_session_options()
        assert options.intra_op_num_threads == engine.ocr_threads()
        assert options.inter_op_num_threads == 1


def test_extractor_status_spells_out_the_second_opinion(monkeypatch):
    monkeypatch.setattr(engine, "tesseract_path", lambda: None)
    assert engine.extractor_status("local-ocr") == "local-ocr · tesseract not found"
    monkeypatch.setattr(engine, "tesseract_path", lambda: r"C:\\x\\tesseract.exe")
    assert engine.extractor_status("local-ocr") == "local-ocr · tesseract found"
    assert engine.extractor_status("openai-vision") == "openai-vision"  # not its business
