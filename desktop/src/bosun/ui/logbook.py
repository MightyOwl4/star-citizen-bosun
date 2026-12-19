"""The logbook's two questions and its Settings group (feature 056).

Thin: what may be read, what the words are and what is written all
live in :mod:`bosun.logbook` (tested headless).
"""

from __future__ import annotations

from pathlib import Path


def _bullets(items) -> str:
    return "<ul style='margin-left:-18px'>" + "".join(f"<li>{i}</li>" for i in items) + "</ul>"


def ask_consent(parent=None) -> bool:
    """THE question. True only on an explicit Agree — closing the
    dialog, Escape and No are all No."""
    from PyQt6.QtWidgets import QDialog, QDialogButtonBox, QLabel, QVBoxLayout

    from bosun.logbook import consent

    dialog = QDialog(parent)
    dialog.setWindowTitle("Bosun — keep a logbook?")
    dialog.setMinimumWidth(620)
    layout = QVBoxLayout(dialog)
    body = QLabel(
        f"<p>{consent.QUESTION}</p>"
        f"<p><b>Sent to your account</b></p>{_bullets(consent.SENT)}"
        f"<p><b>Never sent</b></p>{_bullets(consent.NEVER)}"
        f"<p>{consent.AFTER}</p>")
    body.setWordWrap(True)
    layout.addWidget(body)
    buttons = QDialogButtonBox()
    agree = buttons.addButton("Agree", QDialogButtonBox.ButtonRole.AcceptRole)
    no = buttons.addButton("No", QDialogButtonBox.ButtonRole.RejectRole)
    no.setDefault(True)
    agree.setAutoDefault(False)
    buttons.accepted.connect(dialog.accept)
    buttons.rejected.connect(dialog.reject)
    layout.addWidget(buttons)
    return dialog.exec() == QDialog.DialogCode.Accepted


def ask_import(parent=None) -> bool:
    """The separate question after Agree: old sessions too? Default No."""
    from PyQt6.QtWidgets import QMessageBox

    box = QMessageBox(
        QMessageBox.Icon.Question, "Bosun — import past sessions?",
        "The game keeps the logs of your past sessions on this machine.\n\n"
        "Bosun can read those too, with the same rules, so your logbook does not start "
        "empty. The last 90 days go to your account; older sessions stay on this machine.\n\n"
        "Import past sessions now? (You can do it later from Settings.)",
        QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No, parent)
    box.setDefaultButton(QMessageBox.StandardButton.No)
    return box.exec() == QMessageBox.StandardButton.Yes


STORED_NOTE = "Stored and in use. Paste a new one over it to replace it."

_TELEMETRY_WORDS = {
    "off": "not read (location and balance is switched off)",
    "unavailable": "this build cannot read it",
    "no passphrase": "not read — no passphrase pasted (below)",
    "waiting": "no stream — the game is not running, or Game Telemetry is off in its options",
    "refused": "the game refused the passphrase — it was regenerated there, or this is "
               "another channel's game; paste the current one",
    "delivering": "delivering",
}

PASSPHRASE_HINT = (
    "Since Star Citizen 5.0 the game hands its telemetry only to an app that knows its "
    "passphrase. In the game's options, on the page with the FOIP settings (at the bottom): "
    "set Game Telemetry to Yes, click the passphrase shown there to copy it, and paste it "
    "here. Leave Game Telemetry Actions and Debug Info on No, and Local Services Access on "
    "Local Only — Bosun needs none of them: it reads your aUEC balance from the stream and "
    "never asks the game to do anything. The passphrase stays on this machine, sealed for "
    "your Windows user; Bosun does not take it from the game's files and sends it nowhere "
    "but to the game.")


def add_logbook_group(outer, values: dict, getters: dict, hint, service=None,
                      path: Path | None = None) -> dict:
    """The Settings group. Returns {'changed': bool} — set when the
    consent answer was changed from here (it is written at once)."""
    from PyQt6.QtCore import QTimer
    from PyQt6.QtWidgets import (
        QCheckBox,
        QFormLayout,
        QGroupBox,
        QHBoxLayout,
        QLabel,
        QLineEdit,
        QMessageBox,
        QPushButton,
    )

    from bosun.ledger.db import connect, default_ledger_path
    from bosun.logbook import consent, passphrase, store, telemetry_setting

    result = {"changed": False}
    box = QGroupBox("Logbook")
    form = QFormLayout(box)
    outer.addWidget(box)
    agreed = consent.may_read(int(values[("logbook", "consent")]))  # type: ignore[call-overload]

    state = QLabel()
    state.setWordWrap(True)
    toggle = QPushButton()
    row = QHBoxLayout()
    row.addWidget(state, 1)
    row.addWidget(toggle)
    form.addRow(row)

    def paint() -> None:
        if not agreed:
            words = "Off — nothing is read."
        elif service is not None and service.stopped:
            # switched off and on again here: the stopped logbook stays stopped
            words = "On — from the next start of Bosun."
        else:
            words = "On — Bosun reads the game's log and telemetry and keeps your logbook."
        state.setText(words)
        toggle.setText("Turn off" if agreed else "Turn on…")

    def flip() -> None:
        nonlocal agreed
        if agreed:
            consent.record_answer(False, path)
            agreed = False
            # off means off now, not at the next start: the running
            # logbook stops reading and sends nothing more
            if service is not None:
                service.stop()
            import_btn.setEnabled(False)
        elif ask_consent(box):
            consent.record_answer(True, path)
            agreed = True
        else:
            return
        result["changed"] = True
        paint()

    toggle.clicked.connect(flip)
    paint()

    for label, key in (("Location, balance and ships", ("logbook", "location_balance")),
                       ("Inventory movements, purchases and transfers",
                        ("logbook", "inventory_purchases"))):
        check = QCheckBox(label)
        check.setChecked(bool(values[key]))
        form.addRow("", check)
        getters[key] = check.isChecked

    log_path = QLineEdit(str(values[("logbook", "game_log_path")] or ""))
    log_path.setPlaceholderText("found automatically — or the folder holding Game.log")
    form.addRow("Game log", log_path)
    getters[("logbook", "game_log_path")] = lambda: log_path.text().strip()

    # ---- what is happening now ------------------------------------------
    status = QLabel()
    status.setWordWrap(True)
    form.addRow("Now", status)

    def refresh() -> None:
        try:
            conn = connect(default_ledger_path())
            try:
                c = store.counts(conn)
                last_log, last_tel = store.last_at(conn, "log"), store.last_at(conn, "telemetry")
            finally:
                conn.close()
        except Exception as e:  # noqa: BLE001
            status.setText(f"local logbook unreadable: {type(e).__name__}")
            return
        s = service.status() if service is not None else {}
        lines = [
            f"Log: {s.get('log_path') or 'not followed'} · last event {last_log or '—'}",
        ]
        if s.get("live") is False:
            lines.append(f"This game is a test universe ({s.get('environment')}): nothing of it "
                         "is kept — the logbook is of the live universe only.")
        lines += [
            f"Telemetry: {_TELEMETRY_WORDS.get(s.get('telemetry', 'off'), '—')} · "
            f"last balance {last_tel or '—'}",
            f"Kept here: {c['total']} events · waiting to be sent: {c['unsent']}"
            + (f" ({s['push_error']})" if s.get("push_error") else "")
            + (f" · older than 90 days, kept here only: {c['local_only']}"
               if c["local_only"] else ""),
        ]
        if s.get("importing") and s.get("import_progress"):
            done, total = s["import_progress"]
            lines.append(f"Importing past sessions: {done} of {total} logs")
        elif s.get("import_result"):
            r = s["import_result"]
            lines.append(f"Import: {r['error']}" if "error" in r
                         else f"Import done: {r['events']} new events from {r['files']} logs")
        status.setText("\n".join(lines))
        import_btn.setText("Cancel import" if s.get("importing") else "Import past sessions")

    # ---- the game's telemetry passphrase (5.0) ---------------------------
    # Pasted by the player, stored at once (like the logbook's on/off:
    # not with the dialog's Save) and never read from the game's own
    # files. The stored one stands in the field as dots, with "Show":
    # the game shows it in plain text in its own options and the port is
    # this machine's alone, so hiding it for good only made the field
    # look empty (owner, 2026-12-19). Dots by default, for a screenshot.
    pass_path = path.with_name("telemetry.json") if path is not None else None
    phrase = QLineEdit()
    phrase.setEchoMode(QLineEdit.EchoMode.Password)
    phrase.setMaxLength(4 * passphrase.MAX_LEN)  # a wrong paste is told, not cut
    use_btn = QPushButton("Use it")
    forget_btn = QPushButton("Forget")
    show_btn = QPushButton("Show")
    show_btn.setCheckable(True)
    phrase_row = QHBoxLayout()
    phrase_row.addWidget(phrase, 1)
    phrase_row.addWidget(show_btn)
    phrase_row.addWidget(use_btn)
    phrase_row.addWidget(forget_btn)
    form.addRow("Telemetry passphrase", phrase_row)
    phrase_note = QLabel()
    phrase_note.setWordWrap(True)
    phrase_note.setVisible(False)
    form.addRow("", phrase_note)

    def paint_phrase(note: str = "") -> None:
        kept = passphrase.load(pass_path)
        stored = bool(kept)
        phrase.setPlaceholderText("none — paste it from the game's options")
        if not note:  # after a refused paste the paste stays, to be corrected
            phrase.setText(kept)
        paint_use()
        forget_btn.setEnabled(stored)
        # the field is empty on purpose once a passphrase is stored, and
        # an empty field reads as "lost" (owner, 2026-12-19): say it is there
        note = note or (STORED_NOTE if stored else "")
        phrase_note.setText(note)
        phrase_note.setVisible(bool(note))

    def paint_use() -> None:
        text = phrase.text().strip()
        use_btn.setEnabled(bool(text) and text != passphrase.load(pass_path))

    def show_phrase(on: bool) -> None:
        phrase.setEchoMode(QLineEdit.EchoMode.Normal if on else QLineEdit.EchoMode.Password)
        show_btn.setText("Hide" if on else "Show")

    def use_phrase() -> None:
        text = phrase.text().strip()
        if not text:
            return
        why = passphrase.problem(text)
        if why is None:
            try:
                passphrase.save(text, pass_path)
            except OSError as e:
                why = f"could not store it: {type(e).__name__}"
        if why:
            paint_phrase(why[:1].upper() + why[1:] + ".")
            return
        if service is not None:
            service.set_passphrase(text)
        paint_phrase()
        refresh()

    def forget_phrase() -> None:
        try:
            passphrase.forget(pass_path)
        except OSError as e:
            paint_phrase(f"Could not remove it: {type(e).__name__}.")
            return
        if service is not None:
            service.set_passphrase("")
        paint_phrase()
        refresh()

    phrase.textChanged.connect(lambda _text: paint_use())
    show_btn.toggled.connect(show_phrase)
    phrase.returnPressed.connect(use_phrase)
    use_btn.clicked.connect(use_phrase)
    forget_btn.clicked.connect(forget_phrase)
    use_btn.setAutoDefault(False)
    forget_btn.setAutoDefault(False)
    paint_phrase()
    form.addRow(hint(PASSPHRASE_HINT))

    # ---- the Windows setting of the game before 5.0 ----------------------
    # Bosun wrote GRPC_CLIENT_SERVER_ENABLED for the player on request;
    # the game has its own switch now. Offered only for taking it away.
    if telemetry_setting.supported() and telemetry_setting.is_enabled():
        old_state = QLabel()
        old_state.setWordWrap(True)
        old_btn = QPushButton("Remove")
        old_row = QHBoxLayout()
        old_row.addWidget(old_state, 1)
        old_row.addWidget(old_btn)
        form.addRow("Before 5.0", old_row)

        def paint_old() -> None:
            if telemetry_setting.is_enabled():
                old_state.setText(
                    f"The Windows setting {telemetry_setting.NAME} is still there from "
                    "before 5.0. The game has its own switch now and no longer needs it.")
            else:
                old_state.setText("Removed — gone for programs started after your next "
                                  "sign-in to Windows.")
                old_btn.setEnabled(False)

        def remove_old() -> None:
            try:
                telemetry_setting.set_enabled(False)
            except OSError as e:
                QMessageBox.warning(box, "Bosun — telemetry setting",
                                    f"Could not remove the setting: {e}")
            paint_old()

        old_btn.clicked.connect(remove_old)
        old_btn.setAutoDefault(False)
        paint_old()

    # ---- import and clear ------------------------------------------------
    import_btn = QPushButton("Import past sessions")
    clear_btn = QPushButton("Clear local logbook")
    actions = QHBoxLayout()
    actions.addWidget(import_btn)
    actions.addWidget(clear_btn)
    actions.addStretch(1)
    form.addRow("", actions)
    import_btn.setEnabled(service is not None and bool(service.status().get("running")))

    def do_import() -> None:
        if service is None:
            return
        if service.importing:
            service.cancel_import()
        elif ask_import(box):
            service.start_import()
        refresh()

    def do_clear() -> None:
        ask = QMessageBox.question(
            box, "Bosun — clear the local logbook?",
            "This deletes the logbook kept on this machine, including events not yet sent.\n"
            "What is already in your account stays there — delete that on the website, "
            "Settings → Logbook.\n\nClear it?",
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
            QMessageBox.StandardButton.No)
        if ask != QMessageBox.StandardButton.Yes:
            return
        conn = connect(default_ledger_path())
        try:
            store.clear(conn)
        finally:
            conn.close()
        refresh()

    import_btn.clicked.connect(do_import)
    clear_btn.clicked.connect(do_clear)

    form.addRow(hint(
        "Sent: location changes, your balance, ships boarded and called, items and cargo "
        "moved, purchases, sales, trades, ore sold at a refinery, aUEC transfers, when the game "
        "was started and closed and when you entered and left the universe. Never sent: "
        "other players (except the other side of a transfer and the owner of a ship you board), "
        "the log itself, kiosk searches, your handle. Your account keeps 90 days; this "
        "machine keeps everything until you clear it."))

    timer = QTimer(box)
    timer.timeout.connect(refresh)
    timer.start(2000)
    refresh()
    return result
