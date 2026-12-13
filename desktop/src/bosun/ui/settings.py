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
        QSpinBox,
        QVBoxLayout,
    )

    from bosun.capture.dwell import VK
    from bosun.config import (
        SWEEP_MODES,
        config_path,
        env_overrides,
        read_settings,
        save_settings,
        settings_problems,
    )

    path = path or config_path()
    dialog = QDialog(parent)
    dialog.setWindowTitle("Bosun settings")
    dialog.setMinimumWidth(1080)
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

    # two columns: the long-standing groups left, the logbook right —
    # one column no longer fits a 1080p screen
    root = outer
    columns = QHBoxLayout()
    root.addLayout(columns)
    outer = QVBoxLayout()
    right = QVBoxLayout()
    columns.addLayout(outer, 1)
    columns.addLayout(right, 1)

    overridden = env_overrides()
    getters: dict = {}

    def hint(text: str) -> QLabel:
        label = QLabel(text)
        label.setWordWrap(True)
        label.setStyleSheet("color: palette(mid);")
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

    def group(title: str) -> QFormLayout:
        box = QGroupBox(title)
        form = QFormLayout(box)
        outer.addWidget(box)
        return form

    # ---- startup ---------------------------------------------------------
    form = group("Startup")
    text(form, "Startup command", ("startup", "command"),
         placeholder="e.g. ollama serve   (empty = none)",
         tip="one command line, run as if typed in a terminal")
    seconds(form, "Wait for the helper", ("startup", "wait_s"), 1, 600,
            tip="how long the helper endpoint gets to answer after the command")
    form.addRow(hint(
        "Run at start to bring the vision helper up — only when the helper is on and "
        "nothing answers its endpoint yet. Bosun stops what it started when it quits. "
        "If the command fails you get an alert and Bosun carries on with OCR only."))

    # ---- vision helper ---------------------------------------------------
    form = group("Vision helper")
    check(form, "Use the vision helper", ("helper", "enabled"))
    text(form, "Endpoint", ("helper", "base_url"), placeholder="http://127.0.0.1:11434")
    text(form, "Model name", ("helper", "model"),
         tip="the name the endpoint lists the model under — Bosun asks for it by this name")
    seconds(form, "Timeout per read", ("helper", "timeout_s"), 1, 600)
    form.addRow(hint(
        "The model is yours to choose and run; Bosun only needs the endpoint and the "
        "name that endpoint knows the model by."))

    # ---- hotkeys & box scan ----------------------------------------------
    form = group("Hotkeys && box scan")
    chord_tip = "written like <ctrl>+<alt>+r"
    text(form, "Refinery hotkey", (None, "hotkey"), tip=chord_tip)
    text(form, "Box-scan chord", ("sweep", "hotkey"), tip=chord_tip)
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

    # ---- captures --------------------------------------------------------
    form = group("Captures")
    keep = QSpinBox()
    keep.setRange(0, 100000)
    keep.setValue(int(values[("captures", "keep")]))  # type: ignore[call-overload]
    keep.setToolTip("how many captures stay on disk; 0 keeps none")
    form.addRow("Keep the last", keep)
    getters[("captures", "keep")] = lambda: int(keep.value())
    check(form, "Extended box-scan evidence", ("captures", "evidence"),
          tip="per-frame log and crops of shots that read no tooltip — for debugging")

    # ---- logbook (feature 056) ---------------------------------------------
    from bosun.ui.logbook import add_logbook_group

    logbook_result = add_logbook_group(right, values, getters, hint, logbook, path)
    right.addStretch(1)
    outer.addStretch(1)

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
            return
        dialog.accept()

    buttons.accepted.connect(on_save)
    # the logbook's on/off is written the moment it is answered: a
    # Cancel after it still means "restart to apply"
    buttons.rejected.connect(
        lambda: dialog.accept() if logbook_result["changed"] else dialog.reject())
    return dialog.exec() == QDialog.DialogCode.Accepted
