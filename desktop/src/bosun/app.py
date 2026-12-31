"""Application entry point.

GUI imports stay INSIDE main() so every non-GUI layer (extract, vocab,
sync, ledger) remains importable headless — tests and the CLI never
touch Qt.

Feature 009: sign-in lives in the UI (worker-thread PKCE, no CLI
incantation), screenshots can be fed as files (picker + drag-and-drop
— the hotkey pipeline, exactly), and a persistent scan log accounts
for everything that was parsed and what reached the server.
"""

from __future__ import annotations


def main() -> int:  # noqa: PLR0915 (wiring function: declarative, not branchy)
    import logging
    import threading
    import time
    from collections import deque
    from pathlib import Path

    from PyQt6.QtCore import QObject, Qt, QTimer, pyqtSignal, qInstallMessageHandler
    from PyQt6.QtWidgets import (
        QApplication,
        QCheckBox,
        QFileDialog,
        QHBoxLayout,
        QLabel,
        QListWidget,
        QMainWindow,
        QMessageBox,
        QProgressBar,
        QPushButton,
        QSlider,
        QVBoxLayout,
        QWidget,
    )

    from bosun import server as bosun_server
    from bosun._version import __version__
    from bosun.applog import log_startup, show_fatal
    from bosun.auth import forget_tokens, get_valid_tokens, load_tokens, login, revoke_session
    from bosun.capture.dwell import DwellSettings, DwellWatcher
    from bosun.capture.hotkey import grab_game_screen, start_hotkey_listener
    from bosun.capture.sweep import SweepController, start_sweep_listener
    from bosun.config import config_path, load_config
    from bosun.extract.base import make_extractor
    from bosun.extract.boxes.ahead import Ahead
    from bosun.extract.boxes.pipeline import BoxHelper, read_sweep
    from bosun.extract.boxes.session import BOX, NONE, PENDING, BoxSession
    from bosun.extract.helper.health import HelperState, HelperStatus, start_helper
    from bosun.extract.helper.pipeline import read_capture
    from bosun.extract.local_ocr.engine import extractor_status, set_priority, tesseract_path
    from bosun.failure import failure_text
    from bosun.ledger.captures import (
        default_captures_dir,
        overdue,
        prune,
        retain_crops,
        retain_image,
        retain_result,
    )
    from bosun.ledger.db import connect, default_ledger_path, log_scan, recent_scans
    from bosun.logbook import consent as logbook_consent
    from bosun.logbook import places as logbook_places
    from bosun.logbook.service import LogbookService
    from bosun.profile import auth_line, read_profile
    from bosun.startup import ALREADY_UP, OFF, RUNNING, bring_up
    from bosun.state import (
        accept_captures_age_rule,
        captures_age_rule_known,
        hide_startup_skipped,
        last_box_location,
        remember_box_location,
        startup_skipped_hidden,
    )
    from bosun.sync.boxes import diff, fetch_before, missing_rows, push_boxes, tally
    from bosun.sync.client import rest_client
    from bosun.sync.refinery import push_screen
    from bosun.ui.collect_boxes import CollectWindow
    from bosun.ui.confirm import show_confirm_dialog
    from bosun.ui.confirm_boxes import show_confirm_boxes_dialog
    from bosun.ui.plaintext import plain_label
    from bosun.ui.settings import show_settings_dialog
    from bosun.ui.sounds import (
        AudioPrefs,
        Hum,
        cue_seconds,
        load_audio_prefs,
        play_sound,
        save_audio_prefs,
        stop_sound,
    )
    from bosun.ui.tray import Tray, load_app_icon
    from bosun.vocab import default_cache_path, fetch_vocab, load_vocab, save_vocab

    log = logging.getLogger("bosun")
    log_startup(__version__, config_path())
    config = load_config()
    log.info("extractor %s · hotkey %s · sweep %s/%s · helper %s",
             config.extractor, config.hotkey, config.sweep_hotkey, config.sweep_mode,
             "on" if config.helper.enabled else "off")
    log.info("tesseract %s", tesseract_path() or "not found (PATH and the default folder)")
    log.info("ocr priority %s", set_priority(config.ocr_priority))
    if config.supabase_url and bosun_server.problem(config.supabase_url):
        # F-39: an edited config.json (or environment) must not be able to
        # point the app, and with it the sign-in, at a plain-http server
        show_fatal(
            f"Bosun will not use the server address {config.supabase_url}: it "
            f"{bosun_server.problem(config.supabase_url)}.\n\n"
            f'Correct "supabase_url" in {config_path()} (or the BOSUN_SUPABASE_URL '
            "environment variable), or remove it to use this build's own."
        )
        return 2
    vocab_path = default_cache_path()
    if vocab_path.exists():
        vocab = load_vocab(vocab_path)
    elif config.supabase_url:
        log.info("first run: fetching the vocabulary from %s", config.supabase_url)
        try:
            vocab = fetch_vocab(config.supabase_url, config.supabase_key)
        except Exception as e:  # noqa: BLE001 — offline / wrong URL: say so, don't vanish
            show_fatal(
                "Bosun could not fetch the game vocabulary on its first start.\n\n"
                f"{config.supabase_url}\n{type(e).__name__}: {str(e)[:200]}\n\n"
                "Check your connection and start it again."
            )
            return 2
        save_vocab(vocab, vocab_path)
    else:
        show_fatal(
            "Bosun has no server to talk to: this build carries no default and "
            f"{config_path()} names none.\n\n"
            'Add "supabase_url" and "supabase_key" there (the values the web app '
            "uses), or download a release build."
        )
        return 2

    ledger = connect(default_ledger_path())
    # the captures' limits hold at start too: a player who stopped
    # capturing would otherwise keep the old frames for good (F-37)
    captures_age = config.captures_max_age_days
    age_question = 0  # captures the new age limit would delete, the player not yet asked
    if captures_age and not captures_age_rule_known():
        age_question = overdue(default_captures_dir(), captures_age)
        if age_question:
            captures_age = 0  # nothing goes by age until the player has answered
        else:
            accept_captures_age_rule()
    try:
        dropped = prune(default_captures_dir(), config.captures_keep, max_age_days=captures_age)
        if dropped:
            log.info("captures: %d old files removed", dropped)
    except OSError as e:
        log.info("captures not pruned: %s", type(e).__name__)

    # Qt's own warnings (platform plugin, fonts, a null receiver) are
    # stderr-only in a windowed build — route them into the file too
    qInstallMessageHandler(lambda _mode, _ctx, msg: log.info("qt: %s", msg))
    app = QApplication([])

    # stock Qt text runs a notch small next to the RSI launcher — bump
    # ~12% app-wide so Bosun reads at the same size as its neighbour
    base_font = app.font()
    if base_font.pointSizeF() > 0:
        base_font.setPointSizeF(base_font.pointSizeF() * 1.12)
    else:  # pixel-sized fonts (rare) scale the same way
        base_font.setPixelSize(round(base_font.pixelSize() * 1.12))
    app.setFont(base_font)

    IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".bmp", ".webp"}

    class Bridge(QObject):
        # hotkey fires on a pynput thread; auth on a worker thread —
        # Qt work must hop to the GUI thread via signals
        captured = pyqtSignal(object, str)  # image, source
        capture_refused = pyqtSignal(str)  # source: the game was not the window in front
        collect_idle = pyqtSignal()  # a collecting session nobody fed ended itself
        auth_done = pyqtSignal(object)
        auth_failed = pyqtSignal(str)
        profile_read = pyqtSignal(object)  # Profile | None — the Bosun handle (066 T31)
        helper_probed = pyqtSignal(object, object)  # reader | None, HelperStatus
        startup_note = pyqtSignal(str)  # the helper line while the command runs
        startup_failed = pyqtSignal(str)  # the startup command's alert (049)
        startup_skipped = pyqtSignal(str)  # …and its "already running" warning
        read_done = pyqtSignal(object, object, str)  # ReadOutcome, capture path, source
        read_failed = pyqtSignal(str, object, str)  # message, capture path, source
        # the box sweep (042): frames on the sweep thread, the read on the worker
        sweep_frame = pyqtSignal(int)  # frames so far
        sweep_done = pyqtSignal(object)  # Sweep
        # outcome, path, rows, before known?, the location's pairs the scan did not see
        sweep_read_done = pyqtSignal(object, object, object, bool, object)
        sweep_read_failed = pyqtSignal(str, object)  # message, capture path
        # dwell collecting (042): shots on the poller thread, reads on a session worker
        dwell_shot = pyqtSignal(object, object, float, int)  # image, cursor, t, stop
        page_flip = pyqtSignal()  # the page key (poller thread) → the GUI
        page_grid_read = pyqtSignal(object)  # the session whose left page was read (075)
        shot_refused = pyqtSignal()  # the snapshot key, with the game not in front
        shot_read = pyqtSignal(object)  # Shot
        shot_failed = pyqtSignal(str, int)  # message, stop
        # reading ahead (075): the helper's answers while collecting
        ahead_read = pyqtSignal(object, int, object, int)  # Ahead, frame, BoxRead, ms
        ahead_failed = pyqtSignal(object, str)  # Ahead, message
        sweep_helper_read = pyqtSignal(int, int)  # the final read: done, wanted
        toggle_collect = pyqtSignal()
        monitor_notice = pyqtSignal(object)  # uexmonitor Notice (072)

    bridge = Bridge()

    # ---- vision helper (feature 041): probe once, decide for the session
    helper_state: dict = {"reader": None, "status": HelperStatus(HelperState.PROBING,
                                                                  endpoint=config.helper.base_url)}

    def probe_helper() -> None:
        helper_state["status"] = HelperStatus(HelperState.PROBING, endpoint=config.helper.base_url)
        helper_label.setText(helper_state["status"].line())
        helper_retry.setEnabled(False)

        def worker() -> None:
            # the startup command only helps the helper along: whatever
            # becomes of it (failed, skipped, even a bug here), the probe
            # still runs and a helper that answers is used
            try:
                bring_helper_up()
            except Exception as e:  # noqa: BLE001
                log.info("startup command: unexpected %s: %s", type(e).__name__, e)
                bridge.startup_failed.emit(f"The startup command could not be run.\n\n{e}")
            try:
                reader, status = start_helper(config, vocab)
            except Exception as e:  # the probe must never take the app down
                reader, status = None, HelperStatus(HelperState.UNREACHABLE, config.helper.model,
                                                    config.helper.base_url, 0, str(e)[:120])
            bridge.helper_probed.emit(reader, status)

        threading.Thread(target=worker, daemon=True).start()

    def on_helper_probed(reader, status) -> None:
        helper_state["reader"] = reader
        helper_state["status"] = status
        helper_label.setText(status.line())
        helper_retry.setEnabled(True)
        helper_retry.setVisible(status.state is not HelperState.OFF)

    bridge.helper_probed.connect(on_helper_probed)

    # ---- the startup command (feature 049): bring the helper up ------
    # Runs on the probe's worker thread, before the probe: only when a
    # command is set, the helper is on, and nothing answers yet. A
    # failure is an alert, never a stop — the probe then reports the
    # helper unreachable and the app works OCR-only, as without it.
    started: dict = {}  # "process": what Bosun started, stopped on quit

    def bring_helper_up() -> None:
        h = config.helper
        if not config.startup.command or not h.enabled or config.extractor != "local-ocr":
            return
        from bosun.extract.helper.client import HelperClient

        def is_up() -> bool:
            return HelperClient(h.base_url, h.model, h.timeout_s).list_models() is not None

        if not is_up():
            bridge.startup_note.emit("vision helper: starting it (startup command)…")
        outcome = bring_up(config.startup.command, config.startup.wait_s, is_up, started)
        if outcome.state not in (OFF, RUNNING):
            log.info("startup command: %s", outcome.state)
        if outcome.alert:
            bridge.startup_failed.emit(outcome.message)
        elif outcome.state == ALREADY_UP and not started.get("warned"):
            started["warned"] = True  # once per session, not on every Retry
            bridge.startup_skipped.emit(outcome.message)

    def startup_box(message: str, *, hideable: bool = False) -> None:
        box = QMessageBox(QMessageBox.Icon.Warning, "Bosun — startup command", message,
                          QMessageBox.StandardButton.Ok, window)
        plain_label(box)  # the message quotes the command's own output
        box.setModal(False)  # an alert, not a gate: the app is already usable
        box.setAttribute(Qt.WidgetAttribute.WA_DeleteOnClose)
        if hideable:
            again = QCheckBox("Don't show this again")
            box.setCheckBox(again)
            box.finished.connect(lambda _=0: again.isChecked() and hide_startup_skipped())
        box.show()

    def on_startup_skipped(message: str) -> None:
        # a runner that starts with Windows answers before Bosun every
        # time: an expected state for that player, not news (the log
        # line still says it). Failures are never silenced.
        if startup_skipped_hidden():
            return
        startup_box(message, hideable=True)

    def on_startup_failed(message: str) -> None:
        startup_box(message + "\n\nBosun carries on: a vision helper that answers anyway "
                              "is still used — check it runs the model you meant. "
                              "Retry on the helper line tries the command again.")

    bridge.startup_note.connect(lambda text: helper_label.setText(text))
    bridge.startup_failed.connect(on_startup_failed)
    bridge.startup_skipped.connect(on_startup_skipped)

    def stop_started() -> None:
        proc = started.get("process")
        if proc is not None:
            proc.stop()

    app.aboutToQuit.connect(stop_started)

    # ---- settings (feature 049): the dialog over config.json ---------
    restart = {"wanted": False}

    # ---- logbook (feature 056) ---------------------------------------
    # Built only with the player's agreement on file: without it no
    # log is opened and no telemetry socket is tried.
    logbook: dict = {"service": None}
    overlay: dict = {}
    # the UEX monitor (072): built only when its setting is on
    monitor: dict = {"service": None, "busy": False}

    def logbook_client():
        tokens = get_valid_tokens(config.supabase_url, config.supabase_key)
        if tokens is None:
            return None
        return rest_client(config.supabase_url, config.supabase_key, tokens.access_token,
                           prefer="return=representation")

    def start_logbook(consent_value: int):
        kinds = logbook_consent.enabled_kinds(
            consent_value, config.logbook.location_balance, config.logbook.inventory_purchases)
        if not kinds:
            return None
        service = LogbookService(default_ledger_path(), kinds,
                                 game_log_path=config.logbook.game_log_path,
                                 client_factory=logbook_client)
        service.start()
        logbook["service"] = service
        app.aboutToQuit.connect(service.stop)
        log.info("logbook on: %d event kinds", len(kinds))
        return service

    def place_from_logbook(read):
        """057: the capture's location by the logbook, or None (logbook
        off, in flight, a place it cannot name)."""
        service = logbook.get("service")
        if service is None or vocab is None:
            return None
        return logbook_places.located(read, service.here(), vocab.stations)

    def place_confirmed(field) -> None:
        """A pushed capture teaches the logbook its place — only when
        the place was read off the screen or picked, never when it came
        from the logbook itself."""
        service = logbook.get("service")
        if service is not None and field is not None and field.source != logbook_places.SOURCE:
            service.place_confirmed(field.value)

    def overlay_snapshot():
        """What the event overlay shows: Bosun's own local store, read
        through a connection of its own."""
        from bosun.logbook import store as logbook_store
        from bosun.ui import overlay as overlay_ui

        conn = overlay.get("conn")
        if conn is None:
            conn = overlay["conn"] = connect(default_ledger_path())
        service = logbook.get("service")
        status = service.status() if service is not None else {"telemetry": "logbook off"}
        code = service._here if service is not None else None
        uuid = service.here() if service is not None else None
        place = next((n for n, u in vocab.stations.items() if u == uuid), None) \
            if (uuid and vocab is not None) else None
        # waiting = what will still be sent (an import leaves old events
        # outside the 90 days unsent for good: they are not "waiting")
        waiting = len(logbook_store.unsent(conn, 500))
        extra = []
        last = monitor["service"].last if monitor["service"] is not None else None
        if last is not None:
            # the last thing the UEX monitor said (072), in its place by time
            at, notice = last
            extra.append((at.strftime("%Y-%m-%dT%H:%M:%S"),
                          overlay_ui.Line("", "uex monitor", "local", notice.body[:90])))
        body = overlay_ui.lines(conn, extra=extra)
        return overlay_ui.header(status, code, place, waiting), body

    def overlay_playing() -> bool:
        from bosun.ui import overlay as overlay_ui

        conn = overlay.get("conn")
        if conn is None:
            conn = overlay["conn"] = connect(default_ledger_path())
        return overlay_ui.in_universe(conn)

    def event_overlay():
        if overlay.get("window") is None:
            from bosun.ui.overlay import Overlay

            overlay["window"] = Overlay(overlay_snapshot, playing=overlay_playing)
        return overlay["window"]

    def ask_logbook_consent() -> None:
        """The one question, once, after the window is up."""
        from bosun.ui.logbook import ask_consent, ask_import

        agreed = ask_consent(window)
        try:
            value = logbook_consent.record_answer(agreed)
        except (OSError, ValueError) as e:
            log.info("logbook answer not saved: %s", e)
            return
        log.info("logbook consent: %s", "agreed" if agreed else "declined")
        if not agreed:
            return
        service = start_logbook(value)
        if service is not None and ask_import(window):
            service.start_import()

    def open_settings() -> None:
        saved = show_settings_dialog(window, logbook=logbook["service"])
        service = logbook["service"]
        if service is not None and service.stopped:
            # switched off in Settings: at once (the service stopped itself);
            # captures no longer take their place from it either
            logbook["service"] = None
            log.info("logbook off (Settings)")
        if not saved:
            return
        ask = QMessageBox.question(
            window, "Bosun — settings saved",
            "Saved. The changes take effect when Bosun starts.\n\nRestart Bosun now?",
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
            QMessageBox.StandardButton.Yes)
        if ask == QMessageBox.StandardButton.Yes:
            restart["wanted"] = True
            app.quit()

    def ask_captures_age() -> None:
        """Once, at the first start with the age limit and captures older
        than it: they were kept under the old rule (a count, no age), so
        they are not deleted unasked. Closed without an answer = asked
        again at the next start, nothing deleted meanwhile."""
        nonlocal captures_age
        from bosun.config import save_settings

        days = config.captures_max_age_days
        box = QMessageBox(
            QMessageBox.Icon.Question, "Bosun — captures older than the new limit",
            f"Bosun now keeps a capture for {days} days at most: a frame of the game shows "
            "other players' names and chat, and none should lie around for good.\n\n"
            f"{age_question} capture{'s' if age_question != 1 else ''} in "
            f"{default_captures_dir()} {'are' if age_question != 1 else 'is'} older than that."
            "\n\nDelete them, or keep every capture? Keeping switches the age limit off "
            "(Settings → Captures changes it, and has a button that deletes them all).",
            QMessageBox.StandardButton.NoButton, window)
        delete_btn = box.addButton("Delete the old ones", QMessageBox.ButtonRole.DestructiveRole)
        keep_btn = box.addButton("Keep all, no age limit", QMessageBox.ButtonRole.AcceptRole)
        later_btn = box.addButton("Ask me later", QMessageBox.ButtonRole.RejectRole)
        box.setDefaultButton(later_btn)
        box.setEscapeButton(later_btn)
        box.exec()
        clicked = box.clickedButton()
        if clicked is delete_btn:
            accept_captures_age_rule()
            captures_age = days
            dropped = prune(default_captures_dir(), config.captures_keep, max_age_days=days)
            log.info("captures: age limit of %d days accepted, %d files removed", days, dropped)
        elif clicked is keep_btn:
            try:
                save_settings({("captures", "max_age_days"): 0})
            except (OSError, ValueError) as e:
                log.info("captures: the age limit could not be switched off: %s",
                         type(e).__name__)
                return
            accept_captures_age_rule()
            log.info("captures: kept, age limit switched off")
        else:
            return
        captures_label.setText(captures_text())

    def on_hotkey() -> None:
        # F-37: only the game is ever grabbed — the chord pressed over a
        # browser or a chat window takes nothing and says so
        img = grab_game_screen()
        if img is None:
            bridge.capture_refused.emit("hotkey")
            return
        bridge.captured.emit(img, "hotkey")

    # ---- scan log -----------------------------------------------------

    def event_line(e: dict) -> str:
        from datetime import datetime

        local_at = datetime.fromisoformat(e["at"]).astimezone().strftime("%Y-%m-%d %H:%M")
        bits = [local_at, e["source"], e["outcome"]]
        if e["station"]:
            bits.append(e["station"])
        if e["orders"] or e["yield_rows"]:
            bits.append(f"{e['orders']} orders / {e['yield_rows']} rows")
        if e["detail"]:
            bits.append(e["detail"])
        if e.get("readers"):
            bits.append(e["readers"])
        return "  ·  ".join(str(b) for b in bits)

    def record(source: str, outcome: str, *, station: str = "", orders: int = 0,
               yield_rows: int = 0, detail: str = "", capture_path: str = "",
               readers: str = "") -> None:
        log_scan(ledger, source=source, outcome=outcome, station=station,
                 orders=orders, yield_rows=yield_rows, detail=detail,
                 capture_path=capture_path, readers=readers)
        log_list.insertItem(0, event_line(recent_scans(ledger, 1)[0]))
        (log.warning if outcome == "error" else log.info)(
            "scan %s %s%s%s", source, outcome,
            f" · {station}" if station else "", f" · {detail}" if detail else "")

    # ---- capture pipeline (hotkey and file share it) ------------------

    # the app never takes focus, so audio is the channel that reaches a
    # player who is in-game — scanner-style cues; mute + volume live in
    # ~/.bosun/audio.json and survive restarts
    audio_prefs = load_audio_prefs()

    def cue(name: str, *, loop: bool = False) -> None:
        if not audio_prefs.muted and audio_prefs.volume > 0:
            play_sound(name, volume=audio_prefs.volume, loop=loop)
        # one sound at a time: a cue cuts the helper's hum, which comes
        # back after it (GUI thread only; the shutter, played from the
        # poller, is told to the hum when its shot arrives)
        if threading.current_thread() is threading.main_thread():
            if loop:
                helper_hum.taken()
            else:
                helper_hum.cut(cue_seconds(name))

    # 075: the vision helper hums whenever it reads ahead, so a helper
    # that never started is heard as silence
    hum_timer = QTimer()
    hum_timer.setSingleShot(True)

    def play_helper_hum() -> None:
        if not audio_prefs.muted and audio_prefs.volume > 0:
            play_sound("scanning_assisted", volume=audio_prefs.volume, loop=True)

    helper_hum = Hum(play=play_helper_hum, stop=stop_sound,
                     later=lambda s: hum_timer.start(int(s * 1000) + 30))
    hum_timer.timeout.connect(helper_hum.wake)

    def push_and_notify(s, source: str) -> None:
        tokens = get_valid_tokens(config.supabase_url, config.supabase_key)
        if tokens is None:
            cue("failed")
            tray.notify("Bosun — sign in required", "use the Sign in button")
            record(source, "error", detail="push blocked: not signed in")
            return
        debug: list[str] = []
        try:
            counts = push_screen(s, config.supabase_url, config.supabase_key,
                                 tokens.access_token, tokens.user_id, debug_log=debug)
        except Exception as e:
            # scan log + sound here; the re-raise lets the confirm
            # dialog display the failure and stay open for a retry
            log.exception("push failed")
            cue("failed")
            record(source, "error", detail=f"push failed: {str(e)[:180]}")
            raise
        if counts["orders"] == 0 and counts["yields"] == 0:
            # "pushed 0 orders" reads like success — spell out the why
            cue("failed")
            reasons = []
            if counts["skipped_rows"]:
                reasons.append(f"{counts['skipped_rows']} rows skipped")
            if counts["skipped_transferred"]:
                reasons.append(f"{counts['skipped_transferred']} already transferred")
            tray.notify(
                "Bosun — nothing pushed",
                (", ".join(reasons) or "nothing recognized") + " — see scan log",
            )
        else:
            cue("pushed")
            tray.notify(
                "Bosun — pushed",
                f"{counts['orders']} orders, {counts['yields']} yield rows"
                + (f", {counts['skipped_transferred']} already transferred"
                   if counts["skipped_transferred"] else ""),
            )
        # per-panel payload + match decision, each its own (persisted)
        # log row; newest-first list, so reversed puts them under the
        # pushed headline recorded last
        for line in reversed(debug):
            record(source, "payload", detail=line)
        # "pushed 0/0" reads like success-with-content — spell out why
        skipped = counts["skipped_transferred"]
        place_confirmed(s.station)
        record(source, "pushed", station=s.station.raw,
               orders=counts["orders"], yield_rows=counts["yields"],
               detail=(f"{skipped} already transferred, skipped" if skipped else ""))

    # Reads run on a worker thread. OCR + helper + tiebreaks + lossless
    # retention take 5–12 s together; a GUI thread held that long paints
    # nothing and Windows stamps the window "Not Responding" (first pilot
    # capture, 2026-11-10). Captures queue, one read at a time, and the
    # hum LOOPS until the ping cuts it, so the wait is never silent.
    pending: deque = deque()  # ("capture", img, source) | ("sweep", Sweep, "sweep")
    in_flight = {"busy": False}

    def handle_capture(img, source: str) -> None:
        pending.append(("capture", img, source))
        pump_captures()

    def handle_sweep(sweep) -> None:
        pending.append(("sweep", sweep, "sweep"))
        pump_captures()

    def pump_captures() -> None:
        if in_flight["busy"] or not pending:
            return
        kind, payload, source = pending.popleft()
        if kind == "sweep":
            start_sweep_read(payload)
            return
        img = payload
        in_flight["busy"] = True
        helper = helper_state["reader"]
        tray.set_status("parsing capture…")
        busy_label.setText("reading… OCR + vision helper" if helper is not None
                           else "reading… OCR only")
        busy_label.setVisible(True)
        # the hum says who is reading: the sonar sweep means the vision
        # helper is engaged for this capture; its absence is the "you
        # forgot to start the model" cue (feature 041)
        cue("scanning_assisted" if helper is not None else "scanning", loop=True)

        def worker() -> None:
            capture_path = None
            try:
                capture_path = retain_image(img, source, keep=config.captures_keep,
                                            max_age_days=captures_age)
                extractor = make_extractor(config, vocab)
                outcome = read_capture(img, extractor, vocab, helper,
                                       helper_timeout_s=config.helper.timeout_s)
                # how long each reader took: the only way to tell a slow
                # OCR from a slow helper afterwards (no content, numbers only)
                log.info("refinery read (%s): %d panels · ocr %.1f s · helper %.1f s",
                         source, len(outcome.screen.panels),
                         outcome.ocr_ms / 1000, outcome.helper_ms / 1000)
                # 057: the logbook knows the station; the banner read
                # stays as the fallback and the cross-check
                outcome.screen.station = place_from_logbook(
                    outcome.screen.station) or outcome.screen.station
                retain_result(capture_path, "ocr", outcome.ocr)
                if outcome.helper is not None:
                    retain_result(capture_path, "helper", outcome.helper)
                    retain_result(capture_path, "merged", outcome.screen.to_dict())
                bridge.read_done.emit(outcome, capture_path, source)
            except Exception as e:  # log, never crash the tray app
                log.exception("capture read failed (%s)", source)
                bridge.read_failed.emit(failure_text(e), capture_path, source)

        threading.Thread(target=worker, daemon=True, name="bosun-capture").start()

    def read_finished() -> None:
        stop_sound()  # the hum loops until told otherwise: this is the telling
        in_flight["busy"] = False
        busy_label.setVisible(False)
        tray.set_status("armed")
        pump_captures()  # the next queued capture, if any

    def on_read_done(outcome, capture_path, source: str) -> None:
        path_str = str(capture_path) if capture_path else ""
        screen = outcome.screen
        n_rows = sum(len(p.rows) for p in screen.panels)
        record(source, "parsed", station=screen.station.raw,
               orders=len(screen.panels), yield_rows=n_rows,
               capture_path=path_str, readers=outcome.readers_line())
        cue("ready")  # the ping cuts the looping hum: dialog is up
        busy_label.setVisible(False)
        try:
            submitted = show_confirm_dialog(
                screen, on_submit=lambda s: push_and_notify(s, source), vocab=vocab,
                header=outcome.header_line(),
            )
            retain_result(capture_path, "confirmed" if submitted else "dismissed",
                          screen.to_dict())
            if not submitted:
                record(source, "dismissed", station=screen.station.raw,
                       capture_path=path_str)
        except Exception as e:
            cue("failed")
            record(source, "error", detail=str(e)[:200], capture_path=path_str)
            tray.notify("Bosun — scan failed", str(e)[:120])
        finally:
            read_finished()

    def on_read_failed(message: str, capture_path, source: str) -> None:
        cue("failed")
        record(source, "error", detail=message, capture_path=str(capture_path or ""))
        tray.notify("Bosun — scan failed", message[:120])
        read_finished()

    def on_capture_refused(source: str) -> None:
        cue("failed")
        tray.notify("Bosun — nothing captured", "Star Citizen is not the window in front")
        record(source, "dismissed", detail="not captured: the game is not the window in front")

    bridge.read_done.connect(on_read_done)
    bridge.read_failed.connect(on_read_failed)
    bridge.captured.connect(handle_capture)
    bridge.capture_refused.connect(on_capture_refused)
    listener = start_hotkey_listener(config.hotkey, on_hotkey)

    # ---- box sweep (042): hold the chord over the kiosk tiles ------------

    def on_sweep_frame(n: int) -> None:
        if n == 1:
            cue("scanning", loop=True)  # the hum runs from the first frame
            tray.set_status("sweeping…")
        busy_label.setText(f"sweeping · {n} frame{'s' if n != 1 else ''}")
        busy_label.setVisible(True)

    def start_sweep_read(sweep) -> None:
        in_flight["busy"] = True
        helper = helper_state["reader"]
        box_helper = BoxHelper(helper.client, vocab) if helper is not None else None
        stop_sound()
        cue("scanning_assisted" if helper is not None else "scanning", loop=True)
        tray.set_status("reading sweep…")
        busy_label.setText(f"reading {len(sweep.frames)} frames… "
                           + ("OCR + vision helper" if helper is not None else "OCR only"))
        busy_label.setVisible(True)
        remembered = last_box_location()

        def worker() -> None:
            capture_path = None
            try:
                outcome = read_sweep(sweep, vocab, box_helper, remembered=remembered,
                                     helper_timeout_s=config.helper.timeout_s,
                                     on_helper_read=bridge.sweep_helper_read.emit)
                # how long the final read took and what it did not have to
                # read again (075; numbers only, no content)
                log.info("sweep read: %d shots · ocr %.1f s (tooltips %.1f s, %d of %d "
                         "reused · grid %.1f s, %d of %d reused) · helper %.1f s "
                         "(%d of %d read ahead)",
                         outcome.frames, outcome.ocr_ms / 1000, outcome.tooltip_ms / 1000,
                         outcome.tooltips_reused, outcome.frames, outcome.grid_ms / 1000,
                         outcome.grids_reused, len(outcome.grid_frames),
                         outcome.helper_ms / 1000, outcome.helper_reused,
                         outcome.helper_wanted)
                t_keep = time.perf_counter()
                if sweep.frames:
                    frame = sweep.frames[max(0, outcome.sharpest_index)].img
                    capture_path = retain_image(frame, "sweep", keep=config.captures_keep,
                                                max_age_days=captures_age)
                    retain_crops(capture_path, outcome.crops)
                if not config.captures_evidence:
                    outcome.ocr.pop("frame_reads", None)
                    outcome.ocr.pop("grid_words", None)
                retain_result(capture_path, "ocr", outcome.ocr)
                if outcome.helper is not None:
                    retain_result(capture_path, "helper", outcome.helper)
                    retain_result(capture_path, "merged", outcome.screen.to_dict())
                # the ledger's side of the diff: only with a location and a session
                screen = outcome.screen
                # 057: the logbook's location goes before the header
                # strip and before the remembered place
                from_log = place_from_logbook(
                    screen.location if screen.location_source == "header" else None)
                if from_log is not None:
                    screen.location, screen.location_source = from_log, "logbook"
                before_known = False
                before = None
                t_ledger = time.perf_counter()
                tokens = get_valid_tokens(config.supabase_url, config.supabase_key)
                if tokens is not None and screen.location is not None \
                        and screen.location.value is not None:
                    try:
                        with rest_client(config.supabase_url, config.supabase_key,
                                         tokens.access_token) as c:
                            before = fetch_before(c, tokens.user_id, screen.location.value)
                        before_known = True
                    except Exception as e:  # offline: the dialog shows "?" for before
                        screen.warnings.append(f"ledger unreachable: {str(e)[:80]}")
                rows = diff(before, screen)
                missing = missing_rows(before, screen)
                t_done = time.perf_counter()
                bridge.sweep_read_done.emit(outcome, capture_path, rows, before_known, missing)
            except Exception as e:  # log, never crash the tray app
                log.exception("sweep read failed")
                bridge.sweep_read_failed.emit(failure_text(e), capture_path)
                return
            # the evidence a finder miss is replayed from (whole frames,
            # lossless: seconds of writing) is kept once the review is up,
            # not before it
            t_ev = time.perf_counter()
            try:
                if sweep.frames and capture_path is not None and config.captures_evidence:
                    retain_crops(capture_path, outcome.misses, kind="miss")
                    retain_crops(capture_path, outcome.torn, kind="torn")
                    retain_crops(capture_path, {i: sweep.frames[i].img
                                                for i in outcome.grid_frames}, kind="grid")
            except Exception:
                log.exception("sweep evidence not kept")
            log.info("sweep after the read: kept %.1f s · ledger %.1f s · "
                     "evidence %.1f s (after the review opened)",
                     (t_ledger - t_keep), (t_done - t_ledger), time.perf_counter() - t_ev)

        threading.Thread(target=worker, daemon=True, name="bosun-sweep-read").start()

    def push_boxes_and_notify(screen, delete=()) -> None:
        tokens = get_valid_tokens(config.supabase_url, config.supabase_key)
        if tokens is None:
            cue("failed")
            tray.notify("Bosun — sign in required", "use the Sign in button")
            record("sweep", "error", detail="push blocked: not signed in")
            raise ValueError("not signed in — use the Sign in button")
        try:
            n, build = push_boxes(screen, config.supabase_url, config.supabase_key,
                                  tokens.access_token, tokens.user_id, delete=delete)
        except Exception as e:
            cue("failed")
            record("sweep", "error", detail=f"push failed: {str(e)[:180]}")
            raise
        remember_box_location(screen.location.raw, screen.location.value)
        place_confirmed(screen.location)
        cue("pushed")
        what = tally(screen.boxes)
        tray.notify("Bosun — boxes replaced",
                    f"{n} material/quality pair{'s' if n != 1 else ''}, {what} "
                    f"at {screen.location.raw}")
        record("sweep", "pushed", station=screen.location.raw, yield_rows=n,
               detail=f"{what} · build {build}")

    def fetch_before_for(location_uuid: str):
        """The review moved to another location: that place's ledger,
        as the signed-in user (raises when signed out or offline — the
        dialog then shows Before unknown and deletes nothing)."""
        tokens = get_valid_tokens(config.supabase_url, config.supabase_key)
        if tokens is None:
            raise ValueError("not signed in")
        with rest_client(config.supabase_url, config.supabase_key, tokens.access_token) as c:
            return fetch_before(c, tokens.user_id, location_uuid)

    def on_sweep_read_done(outcome, capture_path, rows, before_known: bool, missing) -> None:
        close_finishing_window()
        path_str = str(capture_path) if capture_path else ""
        screen = outcome.screen
        station = screen.location.raw if screen.location is not None else ""
        record("sweep", "parsed", station=station, yield_rows=len(screen.boxes),
               capture_path=path_str, readers=outcome.readers_line(),
               detail=" · ".join(screen.warnings))
        cue("ready")
        busy_label.setVisible(False)
        try:
            if not screen.boxes:
                cue("failed")
                tray.notify("Bosun — nothing to confirm",
                            " · ".join(screen.warnings) or "no box tooltip read")
                retain_result(capture_path, "dismissed", screen.to_dict())
                return
            submitted = show_confirm_boxes_dialog(
                screen, rows, on_submit=push_boxes_and_notify, vocab=vocab,
                header=outcome.header_line(), before_known=before_known, missing=missing,
                fetch_before=fetch_before_for,
                # the history says why the review's numbers moved
                on_recheck=lambda: record("sweep", "rechecked", station=station,
                                          capture_path=path_str),
            )
            retain_result(capture_path, "confirmed" if submitted else "dismissed",
                          screen.to_dict())
            if not submitted:
                record("sweep", "dismissed", station=station, capture_path=path_str)
        except Exception as e:
            cue("failed")
            record("sweep", "error", detail=str(e)[:200], capture_path=path_str)
            tray.notify("Bosun — sweep failed", str(e)[:120])
        finally:
            read_finished()

    def on_sweep_read_failed(message: str, capture_path) -> None:
        close_finishing_window()
        cue("failed")
        record("sweep", "error", detail=message, capture_path=str(capture_path or ""))
        tray.notify("Bosun — sweep failed", message[:120])
        read_finished()

    bridge.sweep_frame.connect(on_sweep_frame)
    bridge.sweep_done.connect(handle_sweep)
    bridge.sweep_read_done.connect(on_sweep_read_done)
    bridge.sweep_read_failed.connect(on_sweep_read_failed)

    # ---- dwell collecting (042, the default): the chord toggles a session;
    # a frame is taken each time the cursor stops on a tile, read at once
    # for the collecting window; Done hands the shots to the sweep pipeline
    collect: dict = {"session": None, "window": None, "watcher": None, "reading": 0,
                     "finish_when_idle": False, "ahead": None, "box_helper": None}
    from concurrent.futures import ThreadPoolExecutor

    session_pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="bosun-session")

    # ---- reading ahead (075): while the player collects, the vision
    # helper reads each stop a moment after they moved on from it, one at
    # a time on its own worker. It exists only with a helper that answers
    # and the setting on; without it every path below is the OCR-only one.
    ahead_pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="bosun-helper-ahead")
    ahead_timer = QTimer()
    ahead_timer.setSingleShot(True)
    # the collecting window of a session whose final read is running: it
    # stays, its bar running, until the review opens
    finishing: dict = {"window": None}

    def close_finishing_window() -> None:
        window, finishing["window"] = finishing["window"], None
        if window is not None:
            window.close()

    def paint_ahead(stop: int | None = None) -> None:
        """The helper's mark on a stop's line, and the footer bar."""
        ahead, window = collect["ahead"], collect["window"]
        if ahead is None or window is None or not ahead.alive:
            return
        if stop is not None:
            window.set_helper(stop, ahead.state(stop))
        window.set_ahead(*ahead.progress())

    def pump_ahead() -> None:
        """Ask the helper about the next settled stop, or wake when one
        settles. Nothing here waits: the read runs on its worker and
        answers over the bridge."""
        ahead, session = collect["ahead"], collect["session"]
        if ahead is None or session is None or collect["finish_when_idle"]:
            return
        now = time.monotonic()
        frame = ahead.next(now)
        if frame is None:
            wait = ahead.due(now)
            if wait is not None:
                ahead_timer.start(int(wait * 1000) + 20)
            return
        crop, helper = session.crop(frame), collect["box_helper"]
        if crop is None:
            return
        ahead.started(frame)
        helper_hum.start()
        paint_ahead(ahead.stop_of(frame))

        def work() -> None:
            t0 = time.perf_counter()
            try:
                read = helper.read(crop)
            except Exception as e:  # transport, timeout, JSON: the asking stops
                bridge.ahead_failed.emit(ahead, f"{type(e).__name__}: {str(e)[:100]}")
                return
            bridge.ahead_read.emit(ahead, frame, read, int((time.perf_counter() - t0) * 1000))

        ahead_pool.submit(work)

    def ahead_settled() -> None:
        """A helper read came back (or failed): Done, if it was waiting
        for it, goes on; else the next stop is asked about."""
        if collect["finish_when_idle"]:
            if collect["reading"] == 0:
                finish_collecting()
        else:
            pump_ahead()
        ahead = collect["ahead"]
        if ahead is None or ahead.reading is None:
            helper_hum.stop()  # nothing being read: the hum says so

    def on_ahead_read(ahead, frame: int, read, ms: int) -> None:
        if ahead is not collect["ahead"]:
            return  # an earlier session's answer
        stop = ahead.answered(frame, read, ms)
        session, window = collect["session"], collect["window"]
        if stop is not None and session is not None:
            try:
                _stop, status, line = session.helper_read(frame, read)
            except Exception:  # the live line is a courtesy: the final read merges anyway
                log.exception("reading ahead: the live merge failed")
            else:
                if window is not None:
                    window.set_helper(stop, ahead.state(stop), status, line)
                    window.set_progress(session.progress_lines(), session.summary(),
                                        session.boxes)
                    window.set_busy(collect["reading"])
        paint_ahead()
        ahead_settled()

    def on_ahead_failed(ahead, message: str) -> None:
        if ahead is not collect["ahead"]:
            return
        ahead.failed(message)
        log.info("reading ahead stopped: %s — OCR only from here", message)
        session, window = collect["session"], collect["window"]
        if window is not None and session is not None:
            # every torn line still waiting is the miss it would have been
            lines = {sh.stop: sh.line for sh in session.shots if sh.status == NONE}
            window.helper_gone(lines)
        ahead_settled()

    ahead_timer.timeout.connect(pump_ahead)
    bridge.ahead_read.connect(on_ahead_read)
    bridge.ahead_failed.connect(on_ahead_failed)

    def on_sweep_helper_read(done: int, wanted: int) -> None:
        if finishing["window"] is not None:
            finishing["window"].set_ahead(done, wanted)

    bridge.sweep_helper_read.connect(on_sweep_helper_read)

    def on_dwell_shot(img, xy, t, stop) -> None:  # the poller thread
        cue("shutter")
        bridge.dwell_shot.emit(img, xy, t, stop)

    def on_dwell_shot_gui(img, xy, t, stop) -> None:
        helper_hum.cut(cue_seconds("shutter"))  # the shutter just played
        session = collect["session"]
        if session is None:
            return
        collect["reading"] += 1
        if collect["window"] is not None:
            collect["window"].set_busy(collect["reading"])

        def work() -> None:
            try:
                bridge.shot_read.emit(session.add_shot(img, xy, t, stop))
            except Exception as e:
                bridge.shot_failed.emit(failure_text(e, 120), stop)

        session_pool.submit(work)

    def shot_settled() -> None:
        collect["reading"] = max(0, collect["reading"] - 1)
        window, session = collect["window"], collect["session"]
        if window is not None and session is not None:
            window.set_progress(session.progress_lines(), session.summary(), session.boxes)
            window.set_busy(collect["reading"])
        if collect["finish_when_idle"] and collect["reading"] == 0:
            finish_collecting()

    def on_shot_read(shot) -> None:
        window, session, ahead = collect["window"], collect["session"], collect["ahead"]
        status, line, mark, waiting = shot.status, shot.line, None, False
        if ahead is not None and session is not None and ahead.alive:
            # the clock of "moved on" starts here, at the result the player sees
            if ahead.shown(shot.stop, shot.index, session.kind(shot), time.monotonic()):
                session.retaken(shot.stop)
                mark = ahead.state(shot.stop)
                if shot.status == NONE:
                    # torn, and the helper has yet to look: amber, not the
                    # red that sends the hand back to the tile
                    status, line, waiting = PENDING, session.pending_line(shot), True
        if window is not None:
            window.set_shot(shot.stop, status, line, mark)
            if ahead is not None and ahead.alive:
                window.set_ahead(*ahead.progress())
        if shot.status == BOX:
            cue("ready")
        elif shot.status == NONE:
            # the tooltip may not have been drawn yet: the watcher shoots the
            # same rest again while the cursor stays; the buzz only when it
            # won't — and not for a torn read the helper is about to look at
            watcher = collect["watcher"]
            if (watcher is None or not watcher.miss(shot.stop)) and not waiting:
                cue("failed")
        shot_settled()
        pump_ahead()

    def on_page_grid_read(session) -> None:
        if session is collect["session"]:
            shot_settled()

    bridge.page_grid_read.connect(on_page_grid_read)

    def on_shot_failed(message: str, stop: int) -> None:
        cue("failed")
        window = collect["window"]
        if window is not None:
            window.set_shot(stop, NONE, f"read failed: {message}")
        shot_settled()

    def flip_page() -> None:
        """The player scrolled the warehouse (button or page key): the
        session turns a page and the dwell re-arms where the cursor is."""
        session, window = collect["session"], collect["window"]
        if session is None:
            return
        page = session.flip_page()
        # the page just left is complete: its grid frames the final read
        # will want are read now, behind any shot still waiting, and not
        # at Done (075)
        collect["reading"] += 1

        def left_page() -> None:
            try:
                session.read_page_grid(page - 1)
            except Exception:  # the final read reads them itself
                log.exception("the left page's grid was not read ahead")
            bridge.page_grid_read.emit(session)

        session_pool.submit(left_page)
        if collect["watcher"] is not None:
            collect["watcher"].rearm()
        if window is not None:
            window.set_page(page)
            window.set_progress(session.progress_lines(), session.summary(), session.boxes)
        cue("ready")

    def start_collecting() -> None:
        if collect["session"] is not None:
            finish_collecting()
            return
        session = BoxSession(vocab)
        collect.update(session=session, reading=0, finish_when_idle=False,
                       ahead=None, box_helper=None)
        helper = helper_state["reader"]
        if helper is not None and config.read_ahead:
            collect.update(ahead=Ahead(), box_helper=BoxHelper(helper.client, vocab))
        collect["window"] = CollectWindow(hotkey=config.sweep_hotkey,
                                          on_done=finish_collecting,
                                          on_cancel=cancel_collecting,
                                          on_page=flip_page, page_key=config.page_key)
        watcher = DwellWatcher(
            on_shot=on_dwell_shot,
            settings=DwellSettings(dwell_s=config.dwell_s, still_px=config.dwell_still_px,
                                   move_px=config.dwell_move_px, retry_s=config.dwell_retry_s,
                                   retries=config.dwell_retries, snap_key=config.snap_key,
                                   snap_delay_s=config.snap_delay_s,
                                   auto=config.sweep_mode != "snap",
                                   page_key=config.page_key, idle_s=config.sweep_idle_s),
            on_page=bridge.page_flip.emit,
            # a tap of the snapshot key with the game not in front takes
            # nothing: the buzz in place of the shutter says so, and the
            # collecting window says why
            on_refused=bridge.shot_refused.emit,
            on_idle=bridge.collect_idle.emit,
        )
        collect["watcher"] = watcher
        watcher.start()
        tray.set_status("collecting boxes…")
        busy_label.setText("collecting boxes — hover a tile and hold still")
        busy_label.setVisible(True)

    def stop_collecting() -> None:
        watcher = collect["watcher"]
        if watcher is not None:
            watcher.stop()
        collect["watcher"] = None
        busy_label.setVisible(False)
        tray.set_status("armed")

    def finish_collecting() -> None:
        session = collect["session"]
        if session is None:
            return
        if collect["watcher"] is not None:
            collect["watcher"].stop()
        if collect["reading"] > 0:  # a shot is still being read: finish after it
            collect["finish_when_idle"] = True
            return
        ahead, window = collect["ahead"], collect["window"]
        if ahead is not None and ahead.reading is not None:
            # the helper is on a shot: its answer is a few seconds away and
            # the final read would only ask for it again
            collect["finish_when_idle"] = True
            if window is not None:
                window.set_finishing()
            return
        ahead_timer.stop()
        helper_hum.stop()  # the final read starts its own
        stop_collecting()
        collect.update(session=None, window=None, finish_when_idle=False,
                       ahead=None, box_helper=None)
        sweep = session.to_sweep()
        if ahead is not None:
            sweep.helper_reads = dict(ahead.reads)
            sweep.helper_ms = dict(ahead.read_ms)
            sweep.helper_error = ahead.error
        # with the helper reading ahead the window stays through the final
        # read, its bar running; otherwise it goes now, as it always did
        stays = (ahead is not None and ahead.alive and bool(sweep.frames)
                 and bool(session.boxes))
        if window is not None:
            if stays:
                close_finishing_window()
                window.set_finishing()
                finishing["window"] = window
            else:
                window.close()
        if not sweep.frames or not session.boxes:
            cue("failed")
            tray.notify("Bosun — nothing collected",
                        session.summary() if sweep.frames else "no shots taken")
            record("sweep", "dismissed", detail=f"collecting ended: {session.summary()}")
            # keep the evidence: the shots' finder windows and cursors, so a
            # miss can be replayed against the finder (field test 2026-11-13)
            if config.captures_evidence:
                try:
                    first, crops, sidecar = session.evidence()
                    if first is not None:
                        path = retain_image(first, "sweep", keep=config.captures_keep,
                                            max_age_days=captures_age)
                        retain_crops(path, crops)
                        retain_result(path, "ocr", sidecar)
                except Exception as e:  # evidence is best effort
                    record("sweep", "error", detail=f"evidence not kept: {str(e)[:120]}")
            return
        handle_sweep(sweep)

    def cancel_collecting() -> None:
        session = collect["session"]
        if session is None:
            return
        ahead_timer.stop()
        helper_hum.stop()
        stop_collecting()
        window = collect["window"]
        collect.update(session=None, window=None, finish_when_idle=False,
                       ahead=None, box_helper=None)
        if window is not None:
            window.close()
        record("sweep", "dismissed", detail=f"collecting cancelled: {session.summary()}")

    def on_collect_idle() -> None:
        """No shot for `sweep.idle_s`: the session ends as if Done had
        been pressed — what was collected goes to the review, nothing
        is lost, and the snapshot key stops taking frames."""
        if collect["session"] is None:
            return
        minutes = max(1, round(config.sweep_idle_s / 60))
        tray.notify("Bosun — collecting ended",
                    f"no shot for {minutes} min: the session was closed")
        finish_collecting()

    def on_shot_refused() -> None:
        cue("failed")
        if collect["window"] is not None:
            collect["window"].set_refused()

    bridge.shot_refused.connect(on_shot_refused)
    bridge.collect_idle.connect(on_collect_idle)
    bridge.dwell_shot.connect(on_dwell_shot_gui)
    bridge.shot_read.connect(on_shot_read)
    bridge.shot_failed.connect(on_shot_failed)
    bridge.toggle_collect.connect(start_collecting)
    bridge.page_flip.connect(flip_page)

    if config.sweep_mode == "hold":
        sweep_controller = SweepController(
            fps=config.sweep_fps, max_s=config.sweep_max_s,
            on_done=bridge.sweep_done.emit, on_frame=bridge.sweep_frame.emit,
        )
        sweep_listener = start_sweep_listener(config.sweep_hotkey, sweep_controller)
        sweep_mechanisms = sweep_listener.mechanisms
    else:
        collect_listener = start_hotkey_listener(config.sweep_hotkey, bridge.toggle_collect.emit,
                                                 hotkey_id=2)
        sweep_mechanisms = collect_listener.mechanisms

    # ---- screenshot file feed ----------------------------------------

    def feed_files(paths: list[str]) -> None:
        import cv2

        for p in paths:
            img = cv2.imread(p)
            if img is None:
                record("file", "error", detail=f"unreadable image: {Path(p).name}")
                continue
            handle_capture(img, "file")

    def pick_files() -> None:
        paths, _ = QFileDialog.getOpenFileNames(
            window, "Scan screenshots",
            filter="Screenshots (*.png *.jpg *.jpeg *.bmp *.webp)",
        )
        if paths:
            feed_files(paths)

    class MainWindow(QMainWindow):
        """Accepts dropped screenshot files — same pipeline as the picker."""

        def dragEnterEvent(self, e):  # noqa: N802 (Qt API)
            urls = e.mimeData().urls()
            if urls and all(
                Path(u.toLocalFile()).suffix.lower() in IMAGE_SUFFIXES for u in urls
            ):
                e.acceptProposedAction()

        def dropEvent(self, e):  # noqa: N802 (Qt API)
            feed_files([u.toLocalFile() for u in e.mimeData().urls()])

    # ---- auth row -----------------------------------------------------

    def refresh_auth_row() -> None:
        session = get_valid_tokens(config.supabase_url, config.supabase_key)
        signed_in = session is not None
        # the name shown is the Bosun handle, read from the account —
        # never the one the sign-in provider sent, which may be a real
        # name (066 T31). Until it arrives the line names nobody.
        known = profile_box.get("profile")
        if not signed_in or (known is not None and known.user_id != session.user_id):
            known = profile_box["profile"] = None
        auth_label.setText(auth_line(known) if signed_in else "not signed in")
        discord_btn.setVisible(not signed_in)
        google_btn.setVisible(not signed_in)
        signout_btn.setVisible(signed_in)
        if signed_in and known is None:
            def worker(tokens=session) -> None:
                try:
                    bridge.profile_read.emit(
                        read_profile(config.supabase_url, config.supabase_key, tokens)
                    )
                except Exception as e:
                    log.info("the handle could not be read: %s", str(e)[:200])

            threading.Thread(target=worker, daemon=True, name="bosun-profile").start()

    def on_profile_read(profile) -> None:
        if profile is None:
            return
        session = load_tokens()
        if session is None or session.user_id != profile.user_id:
            return  # signed out, or another account, while the read was under way
        profile_box["profile"] = profile
        auth_label.setText(auth_line(profile))

    def start_login(provider: str) -> None:
        discord_btn.setEnabled(False)
        google_btn.setEnabled(False)
        auth_label.setText("waiting for the browser…")

        def worker() -> None:
            try:
                bridge.auth_done.emit(
                    login(config.supabase_url, config.supabase_key, provider=provider)
                )
            except Exception as e:
                bridge.auth_failed.emit(str(e)[:200])

        threading.Thread(target=worker, daemon=True).start()

    def on_auth_done(tokens) -> None:
        discord_btn.setEnabled(True)
        google_btn.setEnabled(True)
        refresh_auth_row()
        tray.notify("Bosun — signed in", "This app is tied to your Bosun account.")

    def on_auth_failed(message: str) -> None:
        discord_btn.setEnabled(True)
        google_btn.setEnabled(True)
        refresh_auth_row()
        tray.notify("Bosun — sign-in failed", message)

    def sign_out() -> None:
        # here at once; the server is told on a worker thread (F-39: the
        # file alone left the session alive there)
        tokens = forget_tokens()
        refresh_auth_row()
        if tokens is None:
            return

        def worker() -> None:
            ended = revoke_session(config.supabase_url, config.supabase_key, tokens)
            log.info("signed out — %s", "the session was ended on the server" if ended else
                     "the server could not be told; this machine has forgotten the sign-in")

        threading.Thread(target=worker, daemon=True, name="bosun-signout").start()

    bridge.auth_done.connect(on_auth_done)
    bridge.profile_read.connect(on_profile_read)
    bridge.auth_failed.connect(on_auth_failed)

    # ---- window -------------------------------------------------------

    app.setWindowIcon(load_app_icon())
    window = MainWindow()
    window.setWindowTitle("Bosun")
    window.setAcceptDrops(True)
    central = QWidget()
    layout = QVBoxLayout(central)

    layout.addWidget(QLabel(
        f"Refinery capture armed — press {config.hotkey}, or drop a screenshot here"
        f"  ({' + '.join(listener.mechanisms)})"
    ))
    if config.sweep_mode == "hold":
        sweep_label = QLabel(
            f"Box scan armed — hold {config.sweep_hotkey} and hover the kiosk's boxes"
            f"  ({' + '.join(sweep_mechanisms)}"
            + (", hold-to-sweep" if "keyboard-hook" in sweep_mechanisms
               else ", press to start / press to stop") + ")"
        )
        layout.addWidget(sweep_label)
    else:
        sweep_row = QHBoxLayout()
        sweep_row.addWidget(QLabel(
            f"Box scan armed — press {config.sweep_hotkey} at the kiosk, hover each box and "
            f"hold still; press again when done  ({' + '.join(sweep_mechanisms)})"
        ), 1)
        collect_btn = QPushButton("Collect boxes")
        collect_btn.setToolTip("start a collecting session (same as the chord)")
        collect_btn.clicked.connect(start_collecting)
        sweep_row.addWidget(collect_btn)
        layout.addLayout(sweep_row)
    extractor_label = QLabel(f"extractor: {extractor_status(config.extractor)}")
    extractor_label.setToolTip(
        "tesseract is the optional second opinion on uncertain digits — "
        "looked for on the PATH and in C:\\Program Files\\Tesseract-OCR"
    )
    layout.addWidget(extractor_label)

    helper_row = QHBoxLayout()
    # the line quotes the endpoint (model names, error text): as written
    helper_label = plain_label(QLabel(helper_state["status"].line()))
    helper_retry = QPushButton("Retry")
    helper_retry.setToolTip("probe the vision helper endpoint again")
    helper_retry.clicked.connect(probe_helper)
    helper_retry.setEnabled(False)
    helper_row.addWidget(helper_label, 1)
    helper_row.addWidget(helper_retry)
    layout.addLayout(helper_row)
    busy_label = QLabel()  # shown while a read is in flight (worker thread)
    busy_label.setStyleSheet("color: palette(highlight);")
    busy_label.setVisible(False)
    layout.addWidget(busy_label)

    # the logbook's import of past sessions runs for minutes on its own
    # thread: say so here, not only inside Settings
    import_row = QWidget()
    import_box = QHBoxLayout(import_row)
    import_box.setContentsMargins(0, 0, 0, 0)
    import_label = QLabel()
    import_label.setStyleSheet("color: palette(highlight);")
    import_bar = QProgressBar()
    import_bar.setTextVisible(False)
    import_bar.setFixedSize(160, 12)
    import_box.addWidget(import_label)
    import_box.addWidget(import_bar)
    import_box.addStretch(1)
    import_row.setVisible(False)
    layout.addWidget(import_row)
    import_seen = {"running": False}

    def paint_import() -> None:
        service = logbook.get("service")
        running = service is not None and service.importing
        if running:
            done, total = service.import_progress or (0, 0)
            import_label.setText(f"Importing past sessions — {done} of {total} logs" if total
                                 else "Importing past sessions…")
            import_bar.setRange(0, total)  # 0..0 is Qt's busy bar
            import_bar.setValue(done)
        if running == import_seen["running"]:
            return
        import_seen["running"] = running
        import_row.setVisible(running)
        if not busy_label.isVisible():  # a capture in flight keeps its own words
            tray.set_status("importing past sessions…" if running else "armed")
        result = None if running or service is None else service.import_result
        if result and "error" in result:
            tray.notify("Bosun — import failed", str(result["error"])[:120])
        elif result:
            tray.notify("Bosun — import done",
                        f"{result['events']} new events from {result['files']} logs")

    import_timer = QTimer(window)
    import_timer.timeout.connect(paint_import)
    import_timer.start(500)

    def captures_text() -> str:
        if not config.captures_keep:
            return "captures kept: none (captures.keep = 0)"
        return (f"captures kept: last {config.captures_keep}"
                + (f", {captures_age} days at most," if captures_age else "")
                + f" in {default_captures_dir()}")

    captures_label = QLabel(captures_text())
    from bosun.ui.muted import muted_style

    captures_label.setStyleSheet(muted_style())
    layout.addWidget(captures_label)

    auth_row = QHBoxLayout()
    auth_label = plain_label(QLabel())  # shows the player's Bosun handle
    profile_box: dict = {}  # the handle read for this sign-in, once
    discord_btn = QPushButton("Sign in with Discord")
    google_btn = QPushButton("Sign in with Google")
    signout_btn = QPushButton("Sign out")
    discord_btn.clicked.connect(lambda: start_login("discord"))
    google_btn.clicked.connect(lambda: start_login("google"))
    signout_btn.clicked.connect(sign_out)
    auth_row.addWidget(auth_label)
    auth_row.addStretch(1)
    for b in (discord_btn, google_btn, signout_btn):
        auth_row.addWidget(b)
    layout.addLayout(auth_row)

    scan_btn = QPushButton("Scan screenshot…")
    scan_btn.clicked.connect(pick_files)
    layout.addWidget(scan_btn)

    log_label = QLabel("scan log")
    layout.addWidget(log_label)
    log_list = QListWidget()
    # native list rows are padded for touch — single-line log entries
    # read better dense; height tracks the font so the bump scales it
    row_h = log_list.fontMetrics().height() + 4
    log_list.setStyleSheet(f"QListWidget::item {{ height: {row_h}px; padding: 0 2px; }}")
    for e in recent_scans(ledger):
        log_list.addItem(event_line(e))
    layout.addWidget(log_list, 1)

    # ---- audio row: mute + volume, persisted --------------------------

    audio_row = QHBoxLayout()
    mute_box = QCheckBox("mute sounds")
    mute_box.setChecked(audio_prefs.muted)
    volume_slider = QSlider(Qt.Orientation.Horizontal)
    volume_slider.setRange(0, 100)
    volume_slider.setValue(audio_prefs.volume)
    volume_slider.setFixedWidth(140)
    volume_slider.setToolTip(f"volume: {audio_prefs.volume}%")

    def on_mute_toggled(checked: bool) -> None:
        nonlocal audio_prefs
        audio_prefs = AudioPrefs(muted=checked, volume=audio_prefs.volume)
        save_audio_prefs(audio_prefs)
        volume_slider.setEnabled(not checked)

    def on_volume_released() -> None:
        nonlocal audio_prefs
        audio_prefs = AudioPrefs(muted=audio_prefs.muted, volume=volume_slider.value())
        save_audio_prefs(audio_prefs)
        volume_slider.setToolTip(f"volume: {audio_prefs.volume}%")
        cue("ready")  # instant feedback at the new loudness

    mute_box.toggled.connect(on_mute_toggled)
    volume_slider.sliderReleased.connect(on_volume_released)
    volume_slider.setEnabled(not audio_prefs.muted)
    audio_row.addWidget(mute_box)
    audio_row.addWidget(volume_slider)
    audio_row.addStretch(1)
    # closing the window only minimizes to the tray — give the window
    # itself a real way out instead of a trip to the tray context menu
    settings_btn = QPushButton("Settings…")
    settings_btn.clicked.connect(open_settings)
    audio_row.addWidget(settings_btn)
    exit_btn = QPushButton("Quit")
    exit_btn.clicked.connect(app.quit)
    audio_row.addWidget(exit_btn)
    layout.addLayout(audio_row)

    refresh_auth_row()
    window.setCentralWidget(central)
    window.resize(640, 460)
    probe_helper()  # worker thread: the window shows immediately

    tray = Tray(
        window=window,
        hotkey=config.hotkey,
        extractor=extractor_status(config.extractor),
        version=__version__,
        on_quit=app.quit,
        on_settings=lambda: (window.show(), window.raise_(), open_settings()),
        on_overlay=lambda on: event_overlay().set_visible(on),
        overlay_on=config.overlay_enabled,
    )
    # ---- UEX monitor (072): one read a minute, one notification ------------
    def monitor_tick() -> None:
        if monitor["busy"]:  # a slow read: skip this minute
            return
        monitor["busy"] = True

        def worker() -> None:
            try:
                notice = monitor["service"].poll()
            except Exception as e:  # noqa: BLE001 — never take the app down
                log.info("uex monitor: unexpected %s: %s", type(e).__name__, e)
                notice = None
            finally:
                monitor["busy"] = False
            if notice is not None:
                bridge.monitor_notice.emit(notice)

        threading.Thread(target=worker, daemon=True, name="bosun-uex-monitor").start()

    def show_monitor_notice(notice) -> None:
        import webbrowser

        from bosun.uexmonitor import SITE_TAB

        # Windows may still hold it back (Do not disturb, a full-screen game)
        log.info("uex monitor: notification handed to Windows")
        if config.uex_monitor.sound:
            # heard over a full-screen game, where the notification is not seen
            cue("watch_hit")
        tray.notify(notice.title, notice.body[:200], on_click=lambda: webbrowser.open(SITE_TAB))

    if config.uex_monitor.enabled:
        from bosun.uexmonitor.service import Monitor

        monitor["service"] = Monitor(logbook_client, quiet_s=config.uex_monitor.quiet_min * 60)
        bridge.monitor_notice.connect(show_monitor_notice)
        monitor_timer = QTimer(window)
        monitor_timer.timeout.connect(monitor_tick)
        monitor_timer.start(60_000)
        QTimer.singleShot(5_000, monitor_tick)
        log.info("uex monitor on — quiet period %d min", config.uex_monitor.quiet_min)

    # closing the window minimizes to the tray; Quit lives in its menu
    app.setQuitOnLastWindowClosed(False)
    window.show()
    log.info("window up — armed on %s", config.hotkey)
    if config.overlay_enabled:
        # the Settings option: on from the start (the tray item is ticked)
        QTimer.singleShot(0, lambda: event_overlay().set_visible(True))
    if age_question:
        QTimer.singleShot(300, ask_captures_age)
    if logbook_consent.must_ask(config.logbook.consent):
        QTimer.singleShot(600, ask_logbook_consent)
    else:
        start_logbook(config.logbook.consent)
    exit_code = app.exec()
    tray.hide()
    if restart["wanted"]:
        # after the loop ended: this instance's hotkeys and the model it
        # started are released before the next one claims them
        import os
        import subprocess
        import sys

        again = ([sys.executable, *sys.argv[1:]] if getattr(sys, "frozen", False)
                 else [sys.executable, "-m", "bosun", *sys.argv[1:]])
        log.info("restarting")  # not the command line: it names the user's folders
        env = dict(os.environ)
        # a one-file build must unpack afresh, not reuse this instance's
        # temp folder (which is deleted as we exit)
        env["PYINSTALLER_RESET_ENVIRONMENT"] = "1"
        env.pop("_MEIPASS2", None)
        try:
            subprocess.Popen(again, close_fds=True, env=env)  # noqa: S603 — ourselves, same arguments
        except OSError as e:
            log.info("restart failed: %s", e)
    log.info("exit %s", exit_code)
    return exit_code
