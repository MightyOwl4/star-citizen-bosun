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
