"""Secondary text — hints, notes, summaries — in a colour that reads
on both a light and a dark Windows theme.

It used to be `palette(mid)`, which on a dark theme is nearly the
window's own colour: the hints in Settings were all but invisible
(owner, 2026-12-19). The colour is now made from the two that are
certain to be apart, the window's text and the window: mostly the
text, a part of the background.
"""

from __future__ import annotations

TEXT_SHARE = 0.7  # contrast stays above 4.5:1 on white-on-dark and black-on-light alike


def mix(text: tuple[int, int, int], window: tuple[int, int, int]) -> tuple[int, int, int]:
    """The muted colour for `text` on `window` (r, g, b each)."""
    return tuple(round(t * TEXT_SHARE + w * (1 - TEXT_SHARE))  # type: ignore[return-value]
                 for t, w in zip(text, window, strict=True))


def muted_style() -> str:
    """A stylesheet line for a muted label, from the theme in use now."""
    from PyQt6.QtGui import QGuiApplication, QPalette

    palette = QGuiApplication.palette()
    text = palette.color(QPalette.ColorRole.WindowText)
    window = palette.color(QPalette.ColorRole.Window)
    r, g, b = mix((text.red(), text.green(), text.blue()),
                  (window.red(), window.green(), window.blue()))
    return f"color: rgb({r}, {g}, {b});"
