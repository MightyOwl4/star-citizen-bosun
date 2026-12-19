"""Text from outside is shown as written (F-39, DSK-10)."""

from __future__ import annotations

from bosun.ui.plaintext import plain_tip


def test_ordinary_tips_pass_untouched():
    for tip in ("OCR and helper agree · 0.97", "helper read 896, OCR read 968 —\nright-click",
                "", "3 > 2"):
        assert plain_tip(tip) == tip


def test_a_tip_that_could_be_markup_is_spelled_out():
    # what a model (or an endpoint's error page) may send back
    hostile = "helper read <img src='file:///C:/x.png'><b>896</b> & more"
    tip = plain_tip(hostile)
    assert tip.startswith("<qt>") and tip.endswith("</qt>")
    assert "<img" not in tip and "<b>" not in tip
    assert "&lt;img src='file:///C:/x.png'&gt;&lt;b&gt;896&lt;/b&gt; &amp; more" in tip
    # an entity alone would be decoded by Qt: escaped too
    assert "&amp;lt;" in plain_tip("&lt;")


def test_the_confirm_dialogs_route_reader_text_through_it():
    import inspect

    from bosun.ui import confirm, confirm_boxes

    for module in (confirm, confirm_boxes):
        source = inspect.getsource(module)
        for line in source.splitlines():
            if ".setToolTip(" in line and "provenance_text(" in line:
                assert "plain_tip(" in line, line
        assert "plain_label(QLabel(header))" in source
