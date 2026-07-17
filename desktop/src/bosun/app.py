"""PyQt6 entry point. GUI imports stay inside main() so the non-GUI
layers (capture parsing, OCR, ledger) remain importable in the headless
test container."""


def main() -> int:
    from PyQt6.QtWidgets import QApplication, QLabel, QMainWindow

    app = QApplication([])
    window = QMainWindow()
    window.setWindowTitle("Bosun")
    window.setCentralWidget(QLabel("mined → refining → stored → in transit → sold"))
    window.resize(480, 240)
    window.show()
    return app.exec()
