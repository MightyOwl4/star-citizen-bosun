"""Remembered window geometry (~/.bosun/ui.json)."""

from bosun.ui.geometry import Geometry, load_choice, load_geometry, save_choice, save_geometry


def test_geometry_round_trips_and_keeps_other_windows(tmp_path):
    p = tmp_path / "ui.json"
    save_geometry("confirm", Geometry(900, 640, 120, 80), p)
    save_geometry("main", Geometry(600, 400), p)
    assert load_geometry("confirm", p) == Geometry(900, 640, 120, 80)
    assert load_geometry("main", p) == Geometry(600, 400, None, None)


def test_geometry_survives_missing_corrupt_and_silly_values(tmp_path):
    p = tmp_path / "ui.json"
    assert load_geometry("confirm", p) is None
    p.write_text("{not json", encoding="utf-8")
    assert load_geometry("confirm", p) is None
    p.write_text('{"confirm": {"width": 10, "height": 10}}', encoding="utf-8")
    assert load_geometry("confirm", p) is None  # below the minimum: defaults instead
    p.write_text('{"confirm": {"width": 900, "height": 640, "x": "a", "y": 2}}',
                 encoding="utf-8")
    assert load_geometry("confirm", p) == Geometry(900, 640, None, None)


def test_a_choice_is_remembered_beside_the_window_sizes(tmp_path):
    path = tmp_path / "ui.json"
    save_geometry("collect", Geometry(520, 360, 10, 20), path)
    save_choice("settings_tab", "Scanning", path)
    assert load_choice("settings_tab", path) == "Scanning"
    assert load_geometry("collect", path) == Geometry(520, 360, 10, 20)
    assert load_choice("collect", path) is None  # not a word
    assert load_choice("nothing", path) is None
