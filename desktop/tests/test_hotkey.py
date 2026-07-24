import pytest

from bosun.capture.hotkey import parse_win_hotkey


def test_parse_default_hotkey():
    mods, vk = parse_win_hotkey("<ctrl>+<alt>+r")
    assert mods == 0x2 | 0x1
    assert vk == ord("R")


def test_parse_shift_win_and_fkeys():
    assert parse_win_hotkey("<shift>+<win>+5") == (0x4 | 0x8, ord("5"))
    assert parse_win_hotkey("<ctrl>+f12") == (0x2, 0x6F + 12)


@pytest.mark.parametrize("bad", [
    "<ctrl>+<alt>",        # no trigger key
    "<ctrl>+<alt>+space",  # key RegisterHotKey mapping doesn't cover
    "<ctrl>++r",           # empty token
])
def test_parse_rejects_what_it_cannot_express(bad):
    # these fall back to the pynput hook instead of misfiring
    with pytest.raises(ValueError):
        parse_win_hotkey(bad)
