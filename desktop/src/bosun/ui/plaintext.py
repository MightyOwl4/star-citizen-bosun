"""Text that did not come from Bosun is shown as written (F-39, DSK-10).

What a reader returns — the vision helper above all: a model's output,
an endpoint's error text, the model names it lists — ends up in labels
and tooltips, and Qt renders those as rich text whenever the string
looks like markup. A label is told its format; a tooltip has no such
switch, so a tip that could be taken for markup is handed over as
markup that spells itself out.

GUI imports stay inside the functions; `plain_tip` is pure.
"""

from __future__ import annotations

from html import escape


def plain_tip(text: str) -> str:
    """`text` for a tooltip that must show exactly these characters.
    Without `<` or `&` Qt cannot take it for rich text: returned as is.
    Otherwise it goes as rich text with every character escaped, line
    breaks and spacing kept."""
    if "<" not in text and "&" not in text:
        return text
    return f"<qt><span style='white-space:pre-wrap'>{escape(text, quote=False)}</span></qt>"


def plain_label(label):
    """Tell a QLabel (or a QMessageBox) that its text is plain text —
    never markup, whatever it looks like. Returns it, for chaining."""
    from PyQt6.QtCore import Qt

    label.setTextFormat(Qt.TextFormat.PlainText)
    return label
