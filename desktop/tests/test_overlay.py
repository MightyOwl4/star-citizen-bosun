"""The event overlay's text side (the window itself needs a display)."""
from pathlib import Path

from bosun.ledger.db import connect, log_scan
from bosun.logbook import store
from bosun.logbook.parse import Event
from bosun.ui import overlay


def test_each_kind_reads_in_a_few_words_and_names_no_other_player() -> None:
    d = overlay.describe
    assert d("location", {"phase": "arrived", "code": "RR_HUR_LEO"}) == "arrived RR_HUR_LEO"
    assert d("balance", {"balance": 15040903, "delta": 5000000}) == "15,040,903 (+5,000,000)"
    assert d("balance", {"balance": 742}) == "742"
    assert d("purchase", {"quantity": 5, "item": "Drink_bottle", "total": 35, "to": "worn"}) \
        == "5 x Drink_bottle for 35 -> worn"
    assert d("sale", {"quantity": 1, "item": "smg", "price": 168}) == "1 x smg for 168"
    assert d("cargo_left", {"tiles": 1, "code": "RR_HUR_LEO", "stacks_loaded": 4}) \
        == "1 tile(s) at RR_HUR_LEO, 4 stack(s) boxed"
    assert d("transfer", {"direction": "received", "amount": 5000000,
                          "counterparty": "SomeoneElse"}) == "received 5,000,000 aUEC"
    assert d("ship_boarded", {"ship": "Zeus Mk II ES", "owner": "SomeoneElse"}) \
        == "Zeus Mk II ES (another player's)"
    assert d("ship_called", {}) == ""
    assert d("commodity_trade", {"direction": "sold", "boxes_total": 72.0, "total": 10108800,
                                 "boxes": [{"scu": 1.0, "count": 2}]}) \
        == "sold 72 SCU for 10,108,800"
    assert "SomeoneElse" not in d("item_moved", {"type": "Move", "amount": 1, "item": "x",
                                                 "from": {"kind": "location"},
                                                 "to": {"kind": "container"}})


def test_lines_mix_live_events_and_scans_newest_last(tmp_path: Path) -> None:
    conn = connect(tmp_path / "l.sqlite")
    store.add_events(conn, [Event("2026-12-13T09:00:00.000Z", "location",
                                  {"phase": "arrived", "code": "RR_HUR_LEO"})], "log")
    (waiting,) = store.add_events(conn, [Event("2026-12-13T09:05:00.000Z", "balance",
                                               {"balance": 10})], "telemetry")
    store.add_events(conn, [Event("2026-12-12T08:00:00.000Z", "balance", {"balance": 1})],
                     "import")
    first = conn.execute("SELECT id FROM logbook_events ORDER BY at LIMIT 2").fetchall()
    store.mark(conn, [first[1][0]])  # the 09:00 arrival was sent
    log_scan(conn, source="sweep", outcome="pushed", station="EVERUS HARBOR", detail="3 boxes")
    conn.execute("UPDATE scan_events SET at = '2026-12-13T09:02:00+00:00'")
    conn.commit()
    got = overlay.lines(conn)
    assert [(ln.at, ln.what, ln.mark) for ln in got] == [
        ("09:00:00", "location", "sent"),
        ("09:02:00", "box scan", "local"),
        ("09:05:00", "balance", "waiting"),
    ]
    assert got[1].text == "pushed · EVERUS HARBOR · 3 boxes"
    last_two = overlay.lines(conn, rows=2)
    assert len(last_two) == 2 and last_two[-1].at == "09:05:00"
    assert waiting.kind == "balance"


def test_header_and_rendering() -> None:
    h = overlay.header({"telemetry": "delivering"}, "RR_HUR_LEO", "EVERUS HARBOR", 0)
    assert h == "BOSUN  RR_HUR_LEO = EVERUS HARBOR  |  telemetry delivering  |  all sent"
    h = overlay.header({"telemetry": "waiting", "push_error": "not signed in"}, "Some_Code",
                       None, 3)
    assert "Some_Code (no location tied)" in h and "3 waiting" in h and "push: not signed in" in h
    assert overlay.header({}, None, None, 0).startswith("BOSUN  in flight / unknown")
    # on the game's window: the bottom-right corner, a margin in
    assert overlay.corner((0, 0, 5120, 2160), 700, 500) == (5120 - 700 - 12, 2160 - 500 - 12)
    assert overlay.corner((100, 50, 1000, 800), 300, 700) == (100 + 1000 - 300 - 12, 138)
    assert overlay.corner((100, 50, 200, 100), 300, 700) == (100, 50)


def test_an_entry_takes_two_narrow_lines() -> None:
    body = [overlay.Line("09:49:42", "box scan", "local",
                         "parsed · EVERUS HARBOR · 0 of 2 tiles of q860 hovered · 0 of 3 tiles "
                         "of q960 hovered · and a tail that goes on well past the second line "
                         "of the column so that it has to be cut somewhere"),
            overlay.Line("10:16:38", "ship_called", "sent", "")]
    head = overlay.header({"telemetry": "delivering", "push_error": "x" * 40},
                          "Stanton1_Lorville", "LORVILLE", 0)
    got = overlay.text_lines(head, body)
    assert all(len(line) <= overlay.COLS for _mark, line in got)
    assert [m for m, _ in got].count("head") == 2  # the header folds at a separator
    # the state colours the first line only; what happened is plain text
    coloured = [line for mark, line in got if mark == "local"]
    assert coloured == ["09:49:42 box scan          local"]
    detail = [line for mark, line in got if mark == "text"]
    assert detail[0].startswith(overlay.INDENT + "parsed · EVERUS HARBOR")
    assert len(detail) == 2 and detail[1].endswith("…")
    assert [line for mark, line in got if mark == "sent"] == ["10:16:38 ship_called       sent"]
    html = overlay.render("BOSUN <x>", [overlay.Line("09:00:00", "purchase", "sent", "a & b")])
    assert "BOSUN &lt;x&gt;" in html and "a &amp; b" in html and "#7dff8a" in html
    assert "#f2f2f2" in html
    assert "Consolas" in html
    assert overlay.game_rect() is None  # not on Windows here
