"""Panel / station crops from OCR geometry (feature 041, panel reads)."""

import numpy as np

from bosun.extract.helper.crops import crop, pad_for, panel_box, station_box
from bosun.extract.models import (
    Field,
    FieldStatus,
    MaterialRow,
    WorkOrderPanel,
    missing_field,
)


def fld(v, box):
    return Field(v, str(v), 0.9, FieldStatus.OK, "rapidocr", box)


def quad(x0, y0, x1, y1):
    return ((x0, y0), (x1, y0), (x1, y1), (x0, y1))


def test_pad_scales_with_screen_width_with_a_floor():
    assert pad_for(5120) == 80
    assert pad_for(3840) == 60
    assert pad_for(1920) == 40
    assert pad_for(800) == 40


def test_panel_box_spans_every_box_in_the_panel_and_clips_to_the_image():
    row = MaterialRow(material=fld("x", quad(1700, 600, 1900, 630)),
                      quality=fld(330, quad(2000, 600, 2060, 630)),
                      yield_cscu=fld(1019, quad(2100, 600, 2180, 630)),
                      todo_cscu=missing_field(), done_cscu=fld(223, quad(2380, 600, 2440, 630)))
    panel = WorkOrderPanel(order_no=fld(1, quad(1800, 450, 1820, 470)), rows=[row],
                           total_yield_cscu=fld(326.17, quad(2300, 1380, 2420, 1400)),
                           time_remaining_s=missing_field())
    assert panel_box(panel, (2160, 5120, 3)) == (1700 - 80, 2440 + 80, 450 - 80, 1400 + 80)
    # clipping at the image edge (and the 40 px pad floor on a narrow screen)
    assert panel_box(panel, (1000, 2450, 3)) == (1660, 2450, 410, 1000)


def test_panel_box_is_none_without_any_box():
    panel = WorkOrderPanel(order_no=missing_field(), rows=[], total_yield_cscu=missing_field(),
                           time_remaining_s=missing_field())
    assert panel_box(panel, (2160, 5120, 3)) is None


def test_station_box_runs_wide_to_the_right():
    station = fld("RUIN STATION", quad(300, 100, 700, 150))
    assert station_box(station, (2160, 5120, 3)) == (300 - 160, 700 + 160 + 320, 100 - 80, 150 + 80)
    assert station_box(missing_field(), (2160, 5120, 3)) is None


def test_crop_slices_the_image():
    img = np.zeros((100, 200, 3), dtype=np.uint8)
    assert crop(img, (10, 60, 20, 50)).shape == (30, 50, 3)
