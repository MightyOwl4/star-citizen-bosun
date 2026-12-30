"""The settings dialog (feature 049): a form over ~/.bosun/config.json.

Thin on purpose — which keys it owns, what is written and what is
refused all live in :mod:`bosun.config` (tested headless). The file
stays the source of truth: only the keys shown here are written,
everything else in it is kept. Settings are read once at start, so a
save offers a restart instead of re-wiring a running session.
"""

from __future__ import annotations

from pathlib import Path


def show_settings_dialog(parent=None, path: Path | None = None, logbook=None) -> bool:
    """Open the dialog; True when the settings were saved (or the
    logbook was turned on or off from it). `logbook` is the running
    LogbookService, if any — its state is shown, its import started."""
    from PyQt6.QtWidgets import (
        QCheckBox,
        QComboBox,
        QDialog,
        QDialogButtonBox,
        QDoubleSpinBox,
        QFormLayout,
        QGroupBox,
        QHBoxLayout,
        QLabel,
        QLineEdit,
        QMessageBox,
        QPushButton,
        QSpinBox,
        QTabWidget,
        QVBoxLayout,
        QWidget,
    )

    from bosun.capture.dwell import VK
    from bosun.config import (
        OCR_PRIORITIES,
        SETTINGS_TABS,
        SWEEP_MODES,
        config_path,
        env_overrides,
        problem_tab,
        read_settings,
        save_settings,
        settings_problems,
    )
    from bosun.ledger import captures as kept_captures
    from bosun.ui.geometry import load_choice, save_choice

    path = path or config_path()
    dialog = QDialog(parent)
    dialog.setWindowTitle("Bosun settings")
    dialog.setMinimumWidth(680)
    outer = QVBoxLayout(dialog)

    try:
        values = read_settings(path)
        broken = ""
    except (OSError, ValueError) as e:
        values = {}
        broken = f"{path} could not be read ({type(e).__name__}: {str(e)[:120]}). " \
                 "Fix or remove the file, then open settings again."
    if broken:
        note = QLabel(broken)
        note.setWordWrap(True)
        outer.addWidget(note)
        buttons = QDialogButtonBox(QDialogButtonBox.StandardButton.Close)
        buttons.rejected.connect(dialog.reject)
        outer.addWidget(buttons)
        dialog.exec()
        return False

    # tabs (075): one page had outgrown a 1080p screen, then two columns
    # did. One getters map, one Save, whatever tab is showing
    root = outer
    tabs = QTabWidget()
    root.addWidget(tabs)
    pages: dict[str, QVBoxLayout] = {}
    for name in SETTINGS_TABS:
        page = QWidget()
        pages[name] = QVBoxLayout(page)
        tabs.addTab(page, name)
    remembered_tab = load_choice("settings_tab")
    if remembered_tab in SETTINGS_TABS:
        tabs.setCurrentIndex(SETTINGS_TABS.index(remembered_tab))

    from bosun.ui.muted import muted_style

    overridden = env_overrides()
    getters: dict = {}

    def hint(text: str) -> QLabel:
        label = QLabel(text)
        label.setWordWrap(True)
        label.setStyleSheet(muted_style())
        return label

    def lock(widget, key) -> None:
        if key in overridden:
            widget.setEnabled(False)
            widget.setToolTip(f"set by the environment variable {overridden[key]}")

    def text(form, label: str, key, placeholder: str = "", tip: str = "") -> None:
        edit = QLineEdit(str(values[key] if values[key] is not None else ""))
        edit.setPlaceholderText(placeholder)
        if tip:
            edit.setToolTip(tip)
        lock(edit, key)
        form.addRow(label, edit)
        getters[key] = lambda: edit.text().strip()

    def check(form, label: str, key, tip: str = "") -> None:
        box = QCheckBox(label)
        box.setChecked(bool(values[key]))
        if tip:
            box.setToolTip(tip)
        lock(box, key)
        form.addRow("", box)
        getters[key] = box.isChecked

    def seconds(form, label: str, key, low: float, high: float, tip: str = "") -> None:
        spin = QDoubleSpinBox()
        spin.setRange(low, high)
        spin.setDecimals(0)
        spin.setSuffix(" s")
        spin.setValue(float(values[key]))  # type: ignore[arg-type]
        if tip:
            spin.setToolTip(tip)
        form.addRow(label, spin)
        getters[key] = lambda: float(spin.value())

    def choice(form, label: str, key, options: list[tuple[str, object]], tip: str = "") -> None:
        combo = QComboBox()
        for shown, value in options:
            combo.addItem(shown, value)
        index = next((i for i, (_, v) in enumerate(options) if v == values[key]), 0)
        combo.setCurrentIndex(index)
        if tip:
            combo.setToolTip(tip)
        form.addRow(label, combo)
        getters[key] = combo.currentData

    def group(title: str, tab: str) -> QFormLayout:
        box = QGroupBox(title)
        form = QFormLayout(box)
        pages[tab].addWidget(box)
        return form

    # ---- startup ---------------------------------------------------------
    form = group("Startup", "General")
    text(form, "Startup command", ("startup", "command"),
         placeholder="e.g. ollama serve   (empty = none)",
         tip="one command line, run as if typed in a terminal")
    seconds(form, "Wait for the helper", ("startup", "wait_s"), 1, 600,
            tip="how long the helper endpoint gets to answer after the command")
    form.addRow(hint(
        "Run at start to bring the vision helper up — only when the helper is on and "
        "nothing answers its endpoint yet. Bosun stops what it started when it quits. "
        "If the command fails you get an alert and Bosun carries on with OCR only."))

    # ---- hotkeys, then the box scan ----------------------------------------
    form = group("Hotkeys", "General")
    chord_tip = "written like <ctrl>+<alt>+r"
    text(form, "Refinery hotkey", (None, "hotkey"), tip=chord_tip)
    text(form, "Box-scan chord", ("sweep", "hotkey"), tip=chord_tip)
    form = group("Box scan", "Scanning")
    mode_words = {
        "snap": "snap — a shot per tap of the snapshot key",
        "dwell": "dwell — also a shot when the cursor rests on a tile",
        "hold": "hold — a burst while the chord is held",
    }
    choice(form, "Scan mode", ("sweep", "mode"), [(mode_words[m], m) for m in SWEEP_MODES])
    keys: list[tuple[str, object]] = [("none", None)] + [(k, k) for k in sorted(VK)]
    choice(form, "Snapshot key", ("sweep", "snap_key"), keys)
    choice(form, "Page key", ("sweep", "page_key"), keys,
           tip="press it after scrolling the warehouse: the collection turns a page")
    check(form, "Read ahead while collecting", ("sweep", "read_ahead"),
          tip="the vision helper reads each shot a moment after you move on, so Done has "
              "little left to wait for; off = it is asked only at Done")

    # ---- reading ---------------------------------------------------------
    form = group("Reading", "Scanning")
    priority_words = {
        "low": "low — the game goes first",
        "normal": "normal",
        "high": "high — the read goes first",
    }
    choice(form, "OCR priority", ("ocr", "priority"),
           [(priority_words[p], p) for p in OCR_PRIORITIES],
           tip="how a read stands against everything else running, the game included")
    form.addRow(hint(
        "Only while a screenshot is being read. High gets the result sooner and can cost "
        "the game a few frames meanwhile; low spares the game, and a read under load "
        "takes longer and hotkeys may answer late."))

    # ---- vision helper ---------------------------------------------------
    form = group("Vision helper", "Scanning")
    check(form, "Use the vision helper", ("helper", "enabled"))
    text(form, "Endpoint", ("helper", "base_url"), placeholder="http://127.0.0.1:11434")
    text(form, "Model name", ("helper", "model"),
         tip="the name the endpoint lists the model under — Bosun asks for it by this name")
    seconds(form, "Timeout per read", ("helper", "timeout_s"), 1, 600)
    form.addRow(hint(
        "The model is yours to choose and run; Bosun only needs the endpoint and the "
        "name that endpoint knows the model by."))

    # ---- captures --------------------------------------------------------
    form = group("Captures", "Scanning")
    keep = QSpinBox()
    keep.setRange(0, 100000)
    keep.setValue(int(values[("captures", "keep")]))  # type: ignore[call-overload]
    keep.setToolTip("how many captures stay on disk; 0 keeps none")
    form.addRow("Keep the last", keep)
    getters[("captures", "keep")] = lambda: int(keep.value())
    age = QSpinBox()
    age.setRange(0, 3650)
    age.setSuffix(" days")
    age.setSpecialValueText("no age limit")  # shown at 0
    age.setValue(int(values[("captures", "max_age_days")]))  # type: ignore[call-overload]
    age.setToolTip("a capture older than this is deleted; 0 = the count alone decides")
    form.addRow("…and none older than", age)
    getters[("captures", "max_age_days")] = lambda: int(age.value())
    check(form, "Extended box-scan evidence", ("captures", "evidence"),
          tip="per-frame log and crops of shots that read no tooltip — for debugging")
    # F-37: a frame of the game shows other players' names and chat — the
    # player can be rid of all of them at once, not only wait for the limits
    captures_dir = kept_captures.default_captures_dir()
    delete_row = QHBoxLayout()
    delete_note = QLabel()
    delete_note.setStyleSheet(muted_style())
    delete_btn = QPushButton("Delete captures…")

    def paint_captures() -> None:
        n = len(kept_captures.list_captures(captures_dir))
        delete_note.setText(f"{n} capture{'s' if n != 1 else ''} in {captures_dir}")
        delete_btn.setEnabled(n > 0)

    def delete_captures() -> None:
        n = len(kept_captures.list_captures(captures_dir))
        ask = QMessageBox.question(
            dialog, "Bosun — delete the captures?",
            f"This deletes all {n} captures kept on this machine — the screenshots and what "
            f"was read from them — in\n{captures_dir}\n\nNothing in your Bosun account "
            "changes. It cannot be undone.\n\nDelete them?",
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
            QMessageBox.StandardButton.No)
        if ask != QMessageBox.StandardButton.Yes:
            return
        kept_captures.delete_all(captures_dir)
        paint_captures()

    delete_btn.clicked.connect(delete_captures)
    delete_row.addWidget(delete_note, 1)
    delete_row.addWidget(delete_btn)
    form.addRow(delete_row)
    paint_captures()
    form.addRow(hint(
        "A frame of the game can show other players' names and chat, so none is kept for "
        "good: the count and the age above both apply."))

    # ---- logbook (feature 056) ---------------------------------------------
    from bosun.ui.logbook import add_logbook_group

    logbook_result = add_logbook_group(pages["Logbook"], values, getters, hint, logbook, path)

    # ---- event overlay -----------------------------------------------------
    overlay_box = QGroupBox("Event overlay")
    form = QFormLayout(overlay_box)
    check(form, "Show the event overlay when Bosun starts", ("overlay", "enabled"),
          tip="the readout of the last captures over the game's window")
    form.addRow(hint(
        "A troubleshooting readout over the game. The tray menu shows or hides it at any "
        "time, whatever is set here."))
    # ---- UEX monitor (072) -------------------------------------------------
    monitor_box = QGroupBox("UEX monitor")
    form = QFormLayout(monitor_box)
    pages["Notifications"].addWidget(monitor_box)
    pages["Notifications"].addWidget(overlay_box)
    check(form, "Notify me when a watch finds a listing", ("uex_monitor", "enabled"),
          tip="a Windows notification from Bosun's tray icon; a click opens the tab")
    check(form, "Play a sound as well", ("uex_monitor", "sound"),
          tip="three short chirps, at the volume set in Bosun's window; "
              "silent while 'mute sounds' is ticked there")
    quiet = QSpinBox()
    quiet.setRange(0, 120)
    quiet.setSuffix(" min")
    quiet.setValue(int(values[("uex_monitor", "quiet_min")]))  # type: ignore[call-overload]
    quiet.setToolTip("the least time between two notifications; what arrives meanwhile "
                     "is said together afterwards")
    form.addRow("Quiet period", quiet)
    getters[("uex_monitor", "quiet_min")] = quiet.value
    form.addRow(hint(
        "Watches are made on the website: Trade → UEX monitor. Bosun reads what they "
        "found once a minute and sends nothing. Windows holds a notification back while "
        "Do not disturb is on, which it switches on by itself for a full-screen game: "
        "the sound is heard anyway, and the notification waits in the notification "
        "centre."))
    for layout in pages.values():
        layout.addStretch(1)

    problems_label = QLabel()
    problems_label.setWordWrap(True)
    problems_label.setStyleSheet("color: #d9534f;")
    problems_label.setVisible(False)
    root.addWidget(problems_label)
    root.addWidget(hint(f"Saved to {path}. Changes take effect when Bosun starts."))

    buttons = QDialogButtonBox(
        QDialogButtonBox.StandardButton.Save | QDialogButtonBox.StandardButton.Cancel)
    root.addWidget(buttons)

    def on_save() -> None:
        # an overridden field is not ours to change: write back what the file had
        new = {k: (values[k] if k in overridden else get()) for k, get in getters.items()}
        problems = settings_problems(new)
        if not problems:
            try:
                save_settings(new, path)
            except (OSError, ValueError) as e:
                problems = [f"could not write {path}: {type(e).__name__}: {str(e)[:120]}"]
        if problems:
            problems_label.setText("\n".join(f"• {p}" for p in problems))
            problems_label.setVisible(True)
            where = problem_tab(problems[0])  # the first problem's tab comes to the front
            if where is not None:
                tabs.setCurrentIndex(SETTINGS_TABS.index(where))
            return
        dialog.accept()

    buttons.accepted.connect(on_save)
    # the logbook's on/off is written the moment it is answered: a
    # Cancel after it still means "restart to apply"
    buttons.rejected.connect(
        lambda: dialog.accept() if logbook_result["changed"] else dialog.reject())
    dialog.finished.connect(
        lambda _code: save_choice("settings_tab", tabs.tabText(tabs.currentIndex())))
    return dialog.exec() == QDialog.DialogCode.Accepted
