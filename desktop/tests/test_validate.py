from bosun.extract.local_ocr.layout import reconstruct
from bosun.extract.models import Field, FieldStatus
from bosun.extract.validate import (
    match_station,
    parse_time_s,
    repair_digits,
    snap_quality,
    validate_screen,
)
from conftest import icarus_words

TUNGSTEN = "60f116f4-c02a-45b2-9ded-333747795124"
STILERON = "8cd317a3-df9b-4315-8ac3-0f1fca42dfd4"
ICARUS = "54ab7b59-e808-43c4-9e5b-fbfaa03eb3d5"


def low(raw: str) -> Field[int]:
    return Field(None, raw, 0.6, FieldStatus.LOW_CONF, "test")


def raw_station(raw: str) -> Field[str]:
    return Field(None, raw, 0.6, FieldStatus.LOW_CONF, "test")


def test_section_header_leak_row_is_dropped(vocab):
    # "// RESULTS 02" leaked through as row "ESULTS / 2" at MIC-L5 when
    # the footer anchor misread — furniture with numbers is still not ore
    from bosun.extract.models import MaterialRow, RefineryScreen, WorkOrderPanel

    def f(v, raw):
        return Field(v, raw, 0.6, FieldStatus.LOW_CONF, "test")

    leak = MaterialRow(material=f(None, "ESULTS"), quality=f(2, "2"),
                       yield_cscu=f(2, "2"), todo_cscu=f(0, "0"), done_cscu=f(2, "2"))
    real = MaterialRow(material=f(None, "TUNGSTEN"), quality=f(858, "858"),
                       yield_cscu=f(253, "253"), todo_cscu=f(249, "249"),
                       done_cscu=f(4, "4"))
    panel = WorkOrderPanel(order_no=f(1, "1"), rows=[leak, real],
                           total_yield_cscu=f(None, ""), time_remaining_s=f(None, ""))
    screen = RefineryScreen(station=f(None, "RUIN STATION"), panels=[panel],
                            extractor="test")
    validate_screen(screen, vocab)
    assert [r.material.raw for r in screen.panels[0].rows] == ["TUNGSTEN"]


def test_station_fused_spaceless_title_snaps(vocab):
    f = match_station(raw_station("MIC-L5MODERNICARUSSTATION"), vocab)
    assert f.value == ICARUS
    assert f.status is FieldStatus.SNAPPED


def test_station_fused_title_with_banner_junk_snaps(vocab):
    f = match_station(raw_station("MIC-L5MODERNICARUSSTATION MIGHTYOWL4"), vocab)
    assert f.value == ICARUS


def test_station_generic_fragment_never_snaps(vocab):
    # token_set scores the subset "STATION" 100 against EVERY station —
    # it must stay unresolved, not snap to an arbitrary one
    for junk in ("STATION", "STATIONPROFILE"):
        f = match_station(raw_station(junk), vocab)
        assert f.value is None, junk
        assert f.status is FieldStatus.UNMATCHED, junk


def test_full_screen_validation(vocab):
    screen = reconstruct(icarus_words(), 1100, 600)
    validate_screen(screen, vocab)
    assert screen.station.value == ICARUS
    row = screen.panels[0].rows[0]
    assert row.material.value == TUNGSTEN
    assert row.quality.value == 858
    assert row.quality.status is FieldStatus.OK
    assert row.quality.conf >= 0.97  # exact tier constant beats OCR conf
    assert (row.yield_cscu.value, row.todo_cscu.value, row.done_cscu.value) == (253, 249, 4)
    assert row.yield_cscu.conf >= 0.95  # todo+done corroboration
    assert screen.panels[0].total_yield_cscu.value == 5.58
    assert screen.panels[0].time_remaining_s.value == 12 * 60 + 57


def test_digit_confusion_repair_and_snap(vocab):
    tiers = vocab.tiers[TUNGSTEN]
    f = low("B58")  # B->8 repair, then exact tier
    snap_quality(f, tiers)
    assert (f.value, f.status) == (858, FieldStatus.OK)
    g = low("868")  # one substitution from exactly 858
    snap_quality(g, tiers)
    assert (g.value, g.status) == (858, FieldStatus.SNAPPED)
    h = low("444")  # nowhere near a constant
    snap_quality(h, tiers)
    assert h.status is FieldStatus.UNMATCHED
    assert h.conf <= 0.4


def test_arithmetic_repairs_lowest_confidence(vocab):
    screen = reconstruct(icarus_words(), 1100, 600)
    row = screen.panels[0].rows[0]
    row.todo_cscu.raw = "299"  # misread; yield 253 done 4 disagree
    row.todo_cscu.conf = 0.3
    validate_screen(screen, vocab)
    assert row.todo_cscu.value == 249  # 253 - 4
    assert row.todo_cscu.status is FieldStatus.REPAIRED


def test_hallucinated_quality_gets_flagged(vocab):
    """Backend-agnosticism: an LLM inventing q860 must not pass."""
    f = Field(860, "860", 0.9, FieldStatus.LOW_CONF, "vision-api")
    snap_quality(f, vocab.tiers[TUNGSTEN])
    assert f.status is FieldStatus.UNMATCHED
    assert f.conf <= 0.4


def test_repair_and_time_helpers():
    assert repair_digits("1,652") == "1652"
    assert repair_digits("9O2") == "902"
    assert parse_time_s("12m 57s") == 777
    assert parse_time_s("11h 29m") == 41340
    assert parse_time_s("4h 42m") == 16920
    assert parse_time_s("nonsense") is None
    # OCR noise: one bad glyph must not void the whole ETA (live case
    # 2026-07-22: "31m 41s" read as "31m 415" — the s became a 5)
    assert parse_time_s("31m 415") == 31 * 60
    assert parse_time_s("est 31m 41s") == 31 * 60 + 41
    assert parse_time_s("415") is None
    # 2026-12-27: "41m 51s" read as "4lm 5ls" — a 1 beside a digit read as l
    assert parse_time_s("4lm 5ls") == 41 * 60 + 51
    assert parse_time_s("1Oh 2Im") == 10 * 3600 + 21 * 60
    assert parse_time_s("lm") is None  # no digit to lean on: not guessed


def test_quality_snaps_across_one_dropped_digit():
    from bosun.extract.models import Field, FieldStatus
    from bosun.extract.validate import snap_quality

    # seen live: TIN quality read "88" for tier constant 880
    f = snap_quality(
        Field(88, "88", 0.9, FieldStatus.OK, "rapidocr"), (312, 510, 656, 880)
    )
    assert f.value == 880
    assert f.status is FieldStatus.SNAPPED

    # ambiguous indel (two candidates) must stay unmatched
    f2 = snap_quality(
        Field(88, "88", 0.9, FieldStatus.OK, "rapidocr"), (880, 881)
    )
    assert f2.status is FieldStatus.UNMATCHED


def test_material_matches_despite_stray_punctuation(vocab):
    from bosun.extract.models import Field, FieldStatus
    from bosun.extract.validate import match_material

    # seen live: short names sink below threshold over one dot ("TIN.")
    f = match_material(
        Field(None, "TUNGSTEN.", 0.9, FieldStatus.UNMATCHED, "rapidocr"), vocab, None
    )
    assert f.value is not None
    assert f.status is FieldStatus.OK


def test_a_unit_or_a_number_is_not_a_material(vocab):
    """Field 2026-11-19: "SCU" fuzzed to SCRAP and "1.00SCU" to NITROGEN,
    a whole-looking read with the capacity line where the name should
    be. Such a read is unmatched, so it counts as torn and is retried."""
    from bosun.extract.models import Field, FieldStatus
    from bosun.extract.validate import match_material

    for raw in ("SCU", "1.00SCU", "1.00 SCU", "X1", "X10", "12"):
        f = match_material(Field(None, raw, 0.8, FieldStatus.UNMATCHED, "rapidocr"), vocab, 517)
        assert f.value is None and f.status is FieldStatus.UNMATCHED, raw
    # a few letters are a name: IRON still matches (TIN would too — three)
    f = match_material(Field(None, "IRON", 0.9, FieldStatus.UNMATCHED, "rapidocr"), vocab, None)
    assert f.value is not None and f.status is FieldStatus.OK


def test_arithmetic_accepts_the_yield_or_one_above_never_below():
    """The kiosk rounds to do and done up: the sum is the yield or
    yield + 1 (field corpus 2026-12-10: 186 / 89 / none below)."""
    from bosun.extract.validate import arithmetic_holds

    assert arithmetic_holds(750, 157, 907)
    assert arithmetic_holds(750, 157, 906)  # rounding: one above
    assert not arithmetic_holds(750, 157, 908)  # one below is a misread
    assert not arithmetic_holds(750, 157, 905)
