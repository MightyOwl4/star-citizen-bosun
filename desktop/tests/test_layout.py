from bosun.extract.local_ocr.layout import find_panels, reconstruct
from conftest import icarus_words, word


def test_reconstruct_single_panel():
    screen = reconstruct(icarus_words(), img_width=1100, img_height=600)
    assert "ICARUS STATION" in screen.station.raw
    assert len(screen.panels) == 1
    panel = screen.panels[0]
    assert panel.order_no.value == 1
    assert [r.material.raw for r in panel.rows] == ["TUNGSTEN", "TUNGSTEN"]
    # rank-order column assignment
    assert [r.quality.raw for r in panel.rows] == ["858", "902"]
    assert [r.yield_cscu.raw for r in panel.rows] == ["253", "73"]
    assert [r.todo_cscu.raw for r in panel.rows] == ["249", "73"]
    assert [r.done_cscu.raw for r in panel.rows] == ["4", "1"]
    assert "5.58" in panel.total_yield_cscu.raw
    assert panel.time_remaining_s.raw == "12m 57s"


def test_missing_cell_padded():
    words = [w for w in icarus_words() if not (w.text == "4" and w.cy < 170)]
    screen = reconstruct(words, 1100, 600)
    row = screen.panels[0].rows[0]
    assert row.done_cscu.raw == ""  # padded MISSING at the tail rank


def test_multi_panel_bounds():
    words = icarus_words() + [
        word("PROCESSING", 1400, 60, 140, 22),
        word("WORK ORDER", 1320, 95, 100, 12),
        word("2", 1440, 95, 12, 12),
        word("QUALITY", 1520, 120, 60, 11),
        word("YIELD", 1590, 120, 40, 11),
        word("TO DO", 1640, 120, 40, 11),
        word("DONE", 1690, 120, 38, 11),
        word("STILERON", 1340, 150, 90, 14),
        word("330", 1530, 150, 30, 14),
        word("1652", 1595, 150, 36, 14),
        word("1439", 1645, 150, 36, 14),
        word("213", 1700, 150, 30, 14),
        word("YIELD", 1330, 400, 46, 13),
        word("213.59 cSCU", 1600, 400, 90, 16),
        word("TIME REMAINING", 1330, 470, 120, 13),
        word("11h 29m", 1600, 470, 80, 16),
    ]
    assert len(find_panels(words, 1800)) == 2
    screen = reconstruct(words, 1800, 600)
    assert len(screen.panels) == 2
    assert screen.panels[1].order_no.value == 2
    assert screen.panels[1].rows[0].material.raw == "STILERON"
    assert screen.panels[1].time_remaining_s.raw == "11h 29m"
