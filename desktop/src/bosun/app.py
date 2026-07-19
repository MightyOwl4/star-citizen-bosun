"""Application entry point.

GUI imports stay INSIDE main() so every non-GUI layer (extract, vocab,
sync) remains importable headless — tests and the CLI never touch Qt.
"""

from __future__ import annotations


def main() -> int:
    from PyQt6.QtCore import QObject, pyqtSignal
    from PyQt6.QtWidgets import QApplication, QLabel, QMainWindow, QVBoxLayout, QWidget

    from bosun._version import __version__
    from bosun.auth import LOGIN_HINT, get_valid_tokens
    from bosun.capture.hotkey import grab_primary_monitor, start_hotkey_listener
    from bosun.config import load_config
    from bosun.extract.base import make_extractor
    from bosun.extract.validate import validate_screen
    from bosun.sync.refinery import push_screen
    from bosun.ui.confirm import show_confirm_dialog
    from bosun.ui.tray import Tray, load_app_icon
    from bosun.vocab import default_cache_path, fetch_vocab, load_vocab, save_vocab

    config = load_config()
    vocab_path = default_cache_path()
    if vocab_path.exists():
        vocab = load_vocab(vocab_path)
    elif config.supabase_url:
        vocab = fetch_vocab(config.supabase_url, config.supabase_key)
        save_vocab(vocab, vocab_path)
    else:
        print("configure BOSUN_SUPABASE_URL (or ~/.bosun/config.json) first")
        return 2

    app = QApplication([])

    class Bridge(QObject):
        # hotkey fires on a pynput thread; Qt work must hop to the GUI thread
        captured = pyqtSignal(object)

    bridge = Bridge()

    def on_hotkey() -> None:
        bridge.captured.emit(grab_primary_monitor())

    def push_and_notify(s) -> None:
        tokens = get_valid_tokens(config.supabase_url, config.supabase_key)
        if tokens is None:
            tray.notify("Bosun — sign in required", LOGIN_HINT)
            return
        counts = push_screen(s, config.supabase_url, config.supabase_key,
                             tokens.access_token, tokens.user_id)
        tray.notify(
            "Bosun — pushed",
            f"{counts['orders']} orders, {counts['yields']} yield rows"
            + (f", {counts['skipped_transferred']} already transferred"
               if counts["skipped_transferred"] else ""),
        )

    def handle_capture(img) -> None:
        tray.set_status("parsing capture…")
        try:
            extractor = make_extractor(config, vocab)
            screen = extractor.extract(img)
            validate_screen(screen, vocab)
            show_confirm_dialog(screen, on_submit=push_and_notify, vocab=vocab)
        finally:
            tray.set_status("armed")

    bridge.captured.connect(handle_capture)
    listener = start_hotkey_listener(config.hotkey, on_hotkey)  # noqa: F841

    app.setWindowIcon(load_app_icon())
    window = QMainWindow()
    window.setWindowTitle("Bosun")
    central = QWidget()
    layout = QVBoxLayout(central)
    layout.addWidget(QLabel(f"Refinery capture armed — press {config.hotkey}"))
    layout.addWidget(QLabel(f"extractor: {config.extractor}"))
    session = get_valid_tokens(config.supabase_url, config.supabase_key)
    layout.addWidget(QLabel(
        f"signed in: {session.handle}" if session else LOGIN_HINT
    ))
    window.setCentralWidget(central)
    window.resize(480, 160)

    tray = Tray(
        window=window,
        hotkey=config.hotkey,
        extractor=config.extractor,
        version=__version__,
        on_quit=app.quit,
    )
    # closing the window minimizes to the tray; Quit lives in its menu
    app.setQuitOnLastWindowClosed(False)
    window.show()
    exit_code = app.exec()
    tray.hide()
    return exit_code
