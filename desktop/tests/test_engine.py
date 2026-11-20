import cv2
import numpy as np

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


def test_tesseract_path_prefers_path_then_the_default_folder(monkeypatch, tmp_path):
    import pytesseract

    # on the PATH: that one, pytesseract left alone
    monkeypatch.setattr(engine.shutil, "which", lambda _n: r"D:\\tools\\tesseract.exe")
    assert engine.tesseract_path() == r"D:\\tools\\tesseract.exe"
    # not on the PATH, but in the installer's default folder: found, and
    # pytesseract is pointed at it (the installer never edits PATH)
    monkeypatch.setattr(engine.shutil, "which", lambda _n: None)
    monkeypatch.setenv("ProgramFiles", str(tmp_path))
    exe = tmp_path / "Tesseract-OCR" / "tesseract.exe"
    exe.parent.mkdir()
    exe.write_bytes(b"")
    monkeypatch.setattr(pytesseract.pytesseract, "tesseract_cmd", "tesseract")
    assert engine.tesseract_path() == str(exe)
    assert pytesseract.pytesseract.tesseract_cmd == str(exe)
    # nowhere: None
    exe.unlink()
    assert engine.tesseract_path() is None


def test_extractor_status_spells_out_the_second_opinion(monkeypatch):
    monkeypatch.setattr(engine, "tesseract_path", lambda: None)
    assert engine.extractor_status("local-ocr") == "local-ocr · tesseract not found"
    monkeypatch.setattr(engine, "tesseract_path", lambda: r"C:\\x\\tesseract.exe")
    assert engine.extractor_status("local-ocr") == "local-ocr · tesseract found"
    assert engine.extractor_status("openai-vision") == "openai-vision"  # not its business
