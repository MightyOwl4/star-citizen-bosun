"""Hints and notes must be readable on a dark Windows theme as on a
light one (they were nearly the window's colour on a dark one)."""

from bosun.ui.muted import mix


def _luminance(rgb: tuple[int, int, int]) -> float:
    def channel(c: int) -> float:
        v = c / 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4

    r, g, b = (channel(c) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a: tuple[int, int, int], b: tuple[int, int, int]) -> float:
    hi, lo = sorted((_luminance(a), _luminance(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def test_muted_text_is_readable_on_dark_and_on_light() -> None:
    themes = {
        "Windows 11 dark": ((255, 255, 255), (32, 32, 32)),
        "Windows 11 light": ((0, 0, 0), (243, 243, 243)),
        "classic": ((0, 0, 0), (240, 240, 240)),
    }
    for name, (text, window) in themes.items():
        muted = mix(text, window)
        assert contrast(muted, window) >= 4.5, name  # readable body text
        assert contrast(text, window) > contrast(muted, window), name  # and still quieter


def test_the_old_colour_is_not_used_anywhere() -> None:
    from pathlib import Path

    import bosun.ui

    for file in Path(bosun.ui.__file__).parent.parent.rglob("*.py"):
        if file.name != "muted.py":
            assert "palette(mid)" not in file.read_text(encoding="utf-8"), file.name
