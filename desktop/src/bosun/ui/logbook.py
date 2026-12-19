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


_TELEMETRY_WORDS = {
    "off": "not read (location and balance is switched off)",
    "unavailable": "this build cannot read it",
    "waiting": "no stream — the game is not running, or its telemetry is off",
    "delivering": "delivering",
}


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
    from bosun.logbook import consent, store, telemetry_setting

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
            + (f" ({s['push_error']})" if s.get("push_error") else ""),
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

    # ---- the game's telemetry switch ------------------------------------
    tel_state = QLabel()
    tel_btn = QPushButton()
    tel_row = QHBoxLayout()
    tel_row.addWidget(tel_state, 1)
    tel_row.addWidget(tel_btn)
    form.addRow("Game telemetry", tel_row)

    def paint_tel() -> None:
        if not telemetry_setting.supported():
            tel_state.setText("Windows only")
            tel_btn.setEnabled(False)
            tel_btn.setText("Enable")
            return
        on = telemetry_setting.is_enabled()
        words = "enabled for your Windows user" if on else "not enabled"
        if not telemetry_setting.in_effect():
            # written, but the shell still hands out the old environment
            words += " — in effect once you have signed out of Windows and in again"
        tel_state.setText(words)
        tel_btn.setText("Disable" if on else "Enable…")

    def flip_tel() -> None:
        on = telemetry_setting.is_enabled()
        if not on:
            ask = QMessageBox.question(
                box, "Bosun — enable the game's telemetry?",
                "Star Citizen can publish a local telemetry stream; Bosun reads your aUEC "
                "balance from it and nothing else.\n\n"
                "The game switches it on when it finds the Windows user setting\n"
                f"    {telemetry_setting.NAME}=true\n\n"
                "Bosun will write that one setting for your Windows user. No game file is "
                "touched and nothing is sent to the game. Windows hands the setting to "
                "programs started after your next sign-in: sign out of Windows and in again "
                "(or restart the PC), then start the RSI Launcher and the game."
                "\n\nWrite it now?",
                QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
                QMessageBox.StandardButton.No)
            if ask != QMessageBox.StandardButton.Yes:
                return
        try:
            telemetry_setting.set_enabled(not on)
        except OSError as e:
            QMessageBox.warning(box, "Bosun — telemetry setting",
                                f"Could not change the setting: {e}")
        paint_tel()

    tel_btn.clicked.connect(flip_tel)
    paint_tel()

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
