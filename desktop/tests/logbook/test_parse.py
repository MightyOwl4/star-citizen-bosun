from bosun.logbook import KINDS
from bosun.logbook.parse import NEEDLES, Event, LogParser, wanted
from bosun.logbook.store import SEED_CODES
from logbook import lines as L


def parser() -> LogParser:
    p = LogParser(SEED_CODES)
    assert p.feed(L.LOGIN) == []
    return p


def run(p: LogParser, *lines: str) -> list[Event]:
    out: list[Event] = []
    for line in lines:
        out.extend(p.feed(line))
    return out


def test_the_local_handle_is_learned_and_never_emitted() -> None:
    p = parser()
    assert p.handle == "Pilot"
    events = run(p, L.ARRIVE, L.JOIN_OWN, L.MOVE, L.CALLED, L.BUY, L.BUY_OK, L.LEFT_OWN, L.LEAVE)
    assert events
    assert all("Pilot" not in str(e.payload) for e in events)


def test_location_arrive_and_leave_with_a_known_code() -> None:
    a, b = run(parser(), L.ARRIVE, L.LEAVE)
    assert (a.kind, a.at) == ("location", "2026-11-03T18:39:37.772Z")
    assert a.payload == {"phase": "arrived", "number": 4005457614, "code": "Stanton1_Lorville"}
    assert b.payload == {"phase": "left", "number": 4005457614, "code": "Stanton1_Lorville"}


def test_an_unknown_place_goes_out_by_number_then_is_resolved_and_learned() -> None:
    p = parser()
    a, r = run(p, L.ARRIVE_UNKNOWN, L.REQUEST_INVENTORY)
    assert a.payload["code"] == "#777000111"
    assert r.payload == {"phase": "arrived", "number": 777000111, "code": "RR_ARC_L1",
                         "resolved": True}
    assert p.learned == {777000111: "RR_ARC_L1"}
    # asking again teaches nothing new
    assert p.feed(L.REQUEST_INVENTORY) == []


def test_no_location_event_before_the_login_line_names_the_player() -> None:
    assert LogParser().feed(L.ARRIVE) == []


def test_cargo_left_counts_the_kiosk_tiles() -> None:
    (e,) = run(parser(), L.UNSTOW)
    assert e.kind == "cargo_left"
    assert e.payload == {"tiles": 7, "number": 2026442305, "code": "RR_P6_LEO"}


def test_the_line_s_first_landing_value_is_sticky_and_is_not_trusted() -> None:
    # a real evening at Ruin Station: left, flew about (every line still
    # says "[ruin] -> [0]"), came back ("[ruin] -> [ruin]"), refined
    def line(clock: str, a: int, b: int, c: int, d: int) -> str:
        return (f"<2026-11-29T{clock}.000Z> [Notice] <Update Inventory Location> Player [Pilot] "
                f"is changing location. Landing [{a}] -> [{b}]. Location [{c}] -> [{d}]. "
                f"Pending [0] {L.T}[Inventory]")
    ruin = 2026442305
    p = parser()
    out = run(p, L.LOGIN,
              line("18:35:13", 0, ruin, 0, ruin),
              line("18:53:02", ruin, 0, ruin, 1605649280),
              line("18:53:10", ruin, 0, 1605649280, 1902223495),
              line("20:46:51", ruin, 0, 1902223495, 1605649280),
              line("20:47:28", ruin, ruin, 1605649280, ruin),
              line("20:49:00", ruin, ruin, ruin, 2564631524))
    assert [(e.at[11:19], e.payload["phase"], e.payload["code"]) for e in out] == [
        ("18:35:13", "arrived", "RR_P6_LEO"),
        ("18:53:02", "left", "RR_P6_LEO"),
        ("20:47:28", "arrived", "RR_P6_LEO"),
    ]
    # a log that opens in mid-flight still says which place was left
    (e,) = run(parser(), L.LOGIN, line("18:53:02", ruin, 0, ruin, 1605649280))
    assert e.payload == {"phase": "left", "number": ruin, "code": "RR_P6_LEO"}


def test_stacks_boxed_at_the_kiosk_are_counted_on_the_pull_that_follows() -> None:
    here = [L.STACK_MOVED.format(s=s, n=2026442305) for s in ("20", "25", "31", "38")]
    elsewhere = L.STACK_MOVED.format(s="39", n=308639451)
    p = parser()
    (e,) = run(p, *here, elsewhere, L.UNSTOW)
    assert e.payload == {"tiles": 7, "number": 2026442305, "code": "RR_P6_LEO",
                         "stacks_loaded": 4}
    # the count is used once, and is not part of the event's identity
    (again,) = p.feed(L.UNSTOW)
    assert "stacks_loaded" not in again.payload and again.key == e.key
    # stacks boxed long before say nothing about this pull
    old = L.STACK_MOVED.format(s="20", n=2026442305).replace("T03:10", "T02:10")
    (late,) = run(parser(), old, L.UNSTOW)
    assert "stacks_loaded" not in late.payload


def test_a_purchase_needs_its_success() -> None:
    p = parser()
    assert run(p, L.BUY, L.BUY_OK) == []  # waits a moment for the destination
    (e,) = p.settle()
    assert e.kind == "purchase" and e.at == "2026-11-03T19:07:46.832Z"
    assert e.payload == {"shop": "SCShop_Cargo_Office", "total": 49, "quantity": 7,
                         "item": "Drink_bottle_cruz_01_lux_a", "to": "local",
                         "item_uuid": "72b91153-5a3e-4d71-af5c-f6c57ea2891a"}
    p = parser()
    assert run(p, L.BUY, L.BUY_FAILED) == [] and p.settle() == []
    # a response with no request before it is nothing
    p = parser()
    assert run(p, L.BUY_OK) == [] and p.settle() == []


def test_a_purchase_says_where_the_goods_went() -> None:
    # the game re-queries a worn container at once: backpack or armour
    (worn,) = run(parser(), L.BUY, L.BUY_OK, L.QUERY_WORN)
    assert worn.payload["to"] == "worn"
    # silence means the local inventory; a later listed line releases it
    (local, _unstow) = run(parser(), L.BUY, L.BUY_OK, L.UNSTOW)
    assert local.kind == "purchase" and local.payload["to"] == "local"
    # a container query long after the purchase says nothing about it
    p = parser()
    late = L.QUERY_WORN.replace("19:07:47.577", "19:07:55.000")
    (e,) = run(p, L.BUY, L.BUY_OK, late)
    assert e.payload["to"] == "local"
    # by the clock, without any further line
    p = parser()
    run(p, L.BUY, L.BUY_OK)
    assert p.release_due("2026-11-03T19:07:48.000Z") == []
    (e,) = p.release_due("2026-11-03T19:07:48.700Z")
    assert e.payload["to"] == "local"


def test_a_sale() -> None:
    (e,) = run(parser(), L.SELL, L.SELL_OK)
    assert e.kind == "sale" and e.payload["item"] == "behr_smg_ballistic_01"
    assert e.payload["total"] == 168 and "to" not in e.payload


def test_a_commodity_sale_stands_unless_an_error_follows() -> None:
    p = parser()
    assert p.feed(L.COMMODITY_SELL) == []
    (e,) = p.settle()
    assert e.kind == "commodity_trade"
    assert e.payload == {"direction": "sold", "shop": "SCShop_Pyro_RestStop_Rund_Admin",
                         "total": 536331, "boxes_total": 9.0,
                         "material_uuid": "86d00bd8-08f7-4231-b375-a609803fc46d",
                         "boxes": [{"scu": 1.0, "count": 1}]}
    p = parser()
    assert run(p, L.COMMODITY_SELL, L.COMMODITY_ERROR) == [] and p.settle() == []


def test_a_settled_trade_is_released_by_a_later_listed_line() -> None:
    p = parser()
    out = run(p, L.COMMODITY_SELL, L.UNSTOW)  # the unstow is minutes later
    assert [e.kind for e in out] == ["commodity_trade", "cargo_left"]


def test_a_commodity_purchase() -> None:
    p = parser()
    p.feed(L.COMMODITY_BUY)
    (e,) = p.settle()
    assert e.payload["direction"] == "bought" and e.payload["scu"] == 40.0
    assert e.payload["total"] == 348840 and e.payload["unit_price_cscu"] == 87.209999
    assert e.payload["boxes"] == [{"scu": 4.0, "count": 10}]


def test_an_ore_sale_at_a_refinery_and_its_error() -> None:
    p = parser()
    p.feed(L.REFINERY)
    (e,) = p.settle()
    assert (e.kind, e.payload) == ("ore_sale", {"shop": "SCShop_RefineryAdmin_ORE"})
    # the key it had when it was sent as a refinery order
    assert e.key == Event(e.at, "refinery_order", e.payload).key
    assert e.key != Event(e.at, "sale", e.payload).key
    p = parser()
    assert run(p, L.REFINERY, L.REFINERY_ERROR) == [] and p.settle() == []


def test_a_terminal_listing_is_one_event_per_run() -> None:
    p = parser()
    assert run(p, L.LISTING, L.LISTING, L.LISTING) == []
    (e,) = p.settle()
    assert e.kind == "commodity_listing" and len(e.payload["boxes"]) == 3
    assert "commodityName" not in str(e.payload)


def test_a_listing_line_carries_every_box_size_of_its_commodity() -> None:
    line = L.LISTING.replace("[boxSize[", "[boxSize[4] | unitAmount[16]] [boxSize[2] | "
                             "unitAmount[3]] [boxSize[", 1)
    assert line != L.LISTING
    p = parser()
    assert run(p, line) == []
    (e,) = p.settle()
    assert e.payload["boxes"][:2] == [{"scu": 4.0, "count": 16}, {"scu": 2.0, "count": 3}]
    assert len(e.payload["boxes"]) == 3


def test_boarding_own_ship_carries_no_handle_and_anothers_carries_the_owner() -> None:
    own, echo_none, left, other = (
        run(parser(), L.JOIN_OWN), run(parser(), L.JOIN_OWN_ECHO),
        run(parser(), L.LEFT_OWN), run(parser(), L.JOIN_OTHER))
    assert own[0].kind == "ship_boarded" and own[0].payload == {"ship": "Argo MOLE"}
    assert echo_none == []
    assert left[0].kind == "ship_left" and left[0].payload == {"ship": "Argo MOLE"}
    assert other[0].payload == {"ship": "RSI Zeus Mk II CL", "owner": "Wingmate"}


def test_without_the_login_line_no_owner_is_named() -> None:
    (e,) = LogParser().feed(L.JOIN_OWN)
    assert e.payload == {"ship": "Argo MOLE"}


def test_a_called_ship_and_only_that_ship_is_stored() -> None:
    p = parser()
    called, nothing, stored, again = (
        p.feed(L.CALLED), p.feed(L.STOWED_SOMEONE), p.feed(L.STOWED_OWN), p.feed(L.STOWED_OWN))
    assert [e.kind for e in called] == ["ship_called"] and called[0].payload == {}
    assert nothing == [] and again == []
    assert [e.kind for e in stored] == ["ship_stored"]


def test_item_moves_keep_the_class_and_drop_the_entity_ids() -> None:
    move, carry = run(parser(), L.MOVE, L.CARRY)
    assert move.payload == {"type": "move", "item": "Harvestable_Mineral_1H_Hadanite",
                            "amount": 3, "from": {"kind": "location", "number": 1510935576},
                            "to": {"kind": "container"}}
    assert carry.payload["action"] == "carry" and carry.payload["to"] == {"kind": "none"}
    assert "200000000001" not in str(move.payload) + str(carry.payload)


def test_transfers_name_the_counterparty_once_per_notice() -> None:
    received = run(parser(), *L.RECEIVED)
    assert len(received) == 1
    assert received[0].kind == "transfer"
    assert received[0].payload == {"direction": "received", "amount": 2000000,
                                   "counterparty": "Trader"}
    (sent,) = run(parser(), *L.SENT)
    assert sent.payload == {"direction": "sent", "amount": 150000, "counterparty": "Trader"}


def test_everything_else_yields_nothing() -> None:
    p = parser()
    for line in L.NEGATIVE:
        assert p.feed(line) == [], line
    assert p.settle() == []


def test_no_event_ever_carries_a_stranger() -> None:
    p = parser()
    everything = [L.ARRIVE, *L.NEGATIVE, L.JOIN_OWN, L.MOVE, *L.NEGATIVE, *L.RECEIVED, L.LEAVE]
    events = run(p, *everything) + p.settle()
    assert "Stranger" not in str([e.payload for e in events])
    assert {e.kind for e in events} <= KINDS


def test_keys_are_stable_and_distinct() -> None:
    a1, = run(parser(), L.ARRIVE)
    a2, = run(parser(), L.ARRIVE)
    b, = run(parser(), L.ARRIVE.replace("18:39:37.772", "18:39:37.773"))
    assert a1.key == a2.key != b.key and 8 <= len(a1.key) <= 80


def test_a_purchase_keeps_the_key_the_first_release_gave_it() -> None:
    old = Event("2026-12-13T01:23:39.677Z", "purchase", {
        "shop": "SCShop_Cargo_Office", "price": 35, "quantity": 5,
        "item": "Drink_bottle_cruz_01_lux_a",
        "item_uuid": "72b91153-5a3e-4d71-af5c-f6c57ea2891a"})
    new = Event(old.at, "purchase", {**{k: v for k, v in old.payload.items() if k != "price"},
                                     "total": 35, "to": "worn"})
    assert new.key == old.key
    assert Event(old.at, "purchase", {**new.payload, "quantity": 6}).key != old.key


def test_the_byte_prefilter_passes_listed_lines_only() -> None:
    assert NEEDLES
    for line in (L.ARRIVE, L.BUY, L.COMMODITY_SELL, L.UNSTOW, L.RECEIVED[0], L.MOVE, L.LOGIN):
        assert wanted(line.encode())
    assert not wanted(b"<2026-11-30T15:45:00.000Z> [Notice] <OnOwnerRemoved> Stranger [123]")
    assert not wanted(b"<2026-11-30T15:51:46.701Z> 2,000,000 aUEC")


def test_a_session_starts_with_the_log_and_ends_with_the_quit_line() -> None:
    p = LogParser()
    events = [e for line in (L.STARTED, L.BUILT, L.LOGIN, L.QUIT, L.QUIT, L.LAST)
              for e in p.feed(line)]
    assert [(e.at, e.kind, e.payload) for e in events] == [
        ("2026-12-13T13:43:12.347Z", "session", {"phase": "started"}),
        ("2026-12-13T17:27:20.597Z", "session", {"phase": "ended", "clean": True}),
    ]
    # it ended cleanly: the end of the file adds nothing
    p.last_at = "2026-12-13T17:27:20.599Z"
    assert p.end_session() == []
    assert wanted(L.STARTED.encode()) and wanted(L.QUIT.encode())
    assert not wanted(L.BUILT.encode()) and not wanted(L.LAST.encode())


def test_a_session_without_a_quit_line_ends_at_the_last_line() -> None:
    p = LogParser()
    assert p.end_session() == []  # no session was seen to start
    for line in (L.STARTED, L.BUILT, L.ENV_PUB):
        p.feed(line)
    assert p.end_session() == []  # nothing says when the log last wrote
    p.last_at = "2026-12-13T15:00:00.000Z"
    ended = p.end_session()
    assert [(e.at, e.payload) for e in ended] == [
        ("2026-12-13T15:00:00.000Z", {"phase": "ended", "clean": False})]
    assert p.end_session() == []


def test_entering_and_leaving_the_universe_are_session_phases() -> None:
    """062: playtime is the time in the universe. Nothing of the server
    on the entry line is kept."""
    p = LogParser({})
    got = [(e.at, e.kind, e.payload)
           for line in (L.STARTED, L.JOIN, L.JOIN, L.LEFT, L.LEFT, L.JOIN_AGAIN, L.QUIT)
           for e in p.feed(line)]
    assert got == [
        ("2026-12-13T13:43:12.347Z", "session", {"phase": "started"}),
        ("2026-12-13T13:44:05.003Z", "session", {"phase": "joined"}),  # a repeat adds nothing
        ("2026-12-13T15:27:42.126Z", "session", {"phase": "left"}),  # nor a second leave
        ("2026-12-13T16:25:33.003Z", "session", {"phase": "joined"}),
        # closed in the universe: the session's end ends the stay
        ("2026-12-13T17:27:20.597Z", "session", {"phase": "ended", "clean": True}),
    ]
    # the next log starts at the menu again
    assert [e.payload for line in (L.STARTED, L.JOIN) for e in p.feed(line)] == [
        {"phase": "started"}, {"phase": "joined"}]
    # a leave with no entry before it (a log read from its middle) says nothing
    assert LogParser({}).feed(L.LEFT) == []


# The top of a real Game.log, in its real order: the opening line is
# line 2, the universe is named on line 11 (the same in all 757 logs
# looked at on 2026-12-19) and the first listed line comes hundreds of
# lines later.
LOG_STARTED = "<2026-12-18T13:11:20.435Z> Log started on Fri Dec 18 13:11:20 2026"
ENV_PTU = "<2026-12-18T13:11:20.436Z> [Trace] Environment:   PTU"
ENV_PUB = "<2026-12-18T13:11:20.436Z> [Trace] Environment:   PUB"


def test_a_test_universe_log_yields_nothing() -> None:
    # the game names its universe near the top, AFTER its opening line;
    # a PTU session is not the player's ledger: no session start, no
    # location, no purchase, no end
    from bosun.logbook.parse import ENVIRONMENT_NEEDLE, wanted

    assert wanted(ENV_PTU.encode()) and ENVIRONMENT_NEEDLE in ENV_PTU.encode()
    p = LogParser()
    out = []
    for line in (LOG_STARTED, L.BUILT, ENV_PTU, L.LOGIN, L.ARRIVE, L.BUY, L.BUY_OK,
                 L.COMMODITY_SELL):
        out += p.feed(line)
    p.last_at = "2026-12-18T14:00:00.000Z"
    out += p.settle() + p.release_due("2026-12-18T15:00:00.000Z") + p.end_session()
    assert out == []
    assert p.environment == "PTU" and not p.live


def test_the_session_start_waits_until_the_log_names_its_universe() -> None:
    # the start is read first and told only once the universe is known
    p = LogParser()
    assert p.feed(LOG_STARTED) == [] and p.feed(L.BUILT) == []
    assert p.settle() == [] and p.release_due("2026-12-18T13:11:30.000Z") == []
    started = p.feed(ENV_PUB)
    assert [(e.at, e.kind, e.payload) for e in started] == [
        ("2026-12-18T13:11:20.435Z", "session", {"phase": "started"})]
    assert [e.kind for line in (L.LOGIN, L.ARRIVE) for e in p.feed(line)] == ["location"]
    assert p.environment == "PUB" and p.live


def test_a_log_that_never_names_its_universe_is_the_live_one() -> None:
    # told at its first listed line …
    p = LogParser()
    assert p.feed(LOG_STARTED) == []
    out = [e for line in (L.LOGIN, L.ARRIVE) for e in p.feed(line)]
    assert [e.kind for e in out] == ["session", "location"]
    assert p.live and p.environment is None
    # … or, with no listed line at all, when the log is over
    p = LogParser()
    assert p.feed(LOG_STARTED) == []
    p.last_at = "2026-12-18T13:20:00.000Z"
    assert [e.payload for e in p.end_session()] == [
        {"phase": "started"}, {"phase": "ended", "clean": False}]


def test_a_universe_named_late_stops_the_log_from_there() -> None:
    # not seen in a real log; if the game ever moved the line, what
    # follows it is not kept
    p = LogParser()
    out = [e for line in (LOG_STARTED, L.LOGIN, L.ARRIVE, ENV_PTU, L.BUY, L.BUY_OK)
           for e in p.feed(line)]
    p.last_at = "2026-12-18T14:00:00.000Z"
    out += p.settle() + p.end_session()
    assert [e.kind for e in out] == ["session", "location"]


def test_the_name_is_learned_from_the_lines_5_0_writes() -> None:
    # 5.0 has no "User Login Success" line: without the name every
    # location line is somebody else's and the logbook stays where it was
    for login in (L.LOGIN_50, L.HUB_AUTH):
        p = LogParser(SEED_CODES)
        assert wanted(login.encode()) and p.feed(login) == []
        assert p.handle == "Pilot"
        (e,) = p.feed(L.ARRIVE)
        assert e.kind == "location" and e.payload["phase"] == "arrived"
    # the hub's other lines say nothing, and nothing but the name is kept
    p = LogParser(SEED_CODES)
    assert p.feed(L.HUB_OTHER) == [] and p.handle is None
    assert p.feed(L.ARRIVE) == []
    # a character that is not the current one is not the player
    p = LogParser(SEED_CODES)
    assert p.feed(L.LOGIN_50.replace("STATE_CURRENT", "STATE_ARCHIVED")) == [] and p.handle is None
