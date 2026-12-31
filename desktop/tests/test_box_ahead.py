"""The reading-ahead scheduler (075): every rule of the spec, with the
clock passed in."""

from bosun.extract.boxes.ahead import (
    READ,
    READING,
    REST,
    SKIP,
    TORN,
    WAITING,
    WHOLE,
    Ahead,
)


def test_a_stop_is_settled_two_seconds_after_its_result_showed():
    a = Ahead()
    a.shown(1, 0, WHOLE, now=10.0)
    assert a.next(11.9) is None
    assert a.due(11.0) == 1.0
    assert a.next(12.0) == 0
    assert a.due(12.5) == 0.0


def test_a_retake_starts_the_clock_again_and_drops_the_answer():
    a = Ahead()
    a.shown(1, 0, WHOLE, now=0.0)
    a.started(a.next(2.0))
    assert a.answered(0, "first") == 1
    assert a.state(1) == READ
    assert a.shown(1, 1, WHOLE, now=5.0) is True
    assert a.reads == {}
    assert a.state(1) == WAITING
    assert a.next(6.0) is None
    assert a.next(7.0) == 1


def test_an_answer_for_a_shot_retaken_meanwhile_is_dropped():
    a = Ahead()
    a.shown(1, 0, TORN, now=0.0)
    a.started(a.next(2.0))
    a.shown(1, 1, WHOLE, now=2.5)
    assert a.answered(0, "late") is None
    assert a.reads == {}
    assert a.reading is None
    assert a.next(4.5) == 1


def test_torn_reads_go_first_once_settled_then_whole_then_the_rest_in_order_taken():
    a = Ahead()
    a.shown(1, 0, REST, now=0.0)
    a.shown(2, 1, WHOLE, now=0.0)
    a.shown(3, 2, WHOLE, now=0.0)
    a.shown(4, 3, TORN, now=0.0)
    a.shown(5, 4, TORN, now=1.5)  # not settled yet at 2.0
    order = []
    now = 2.0
    while (i := a.next(now)) is not None:
        a.started(i)
        a.answered(i, f"r{i}")
        order.append(i)
    assert order == [3, 1, 2, 0]
    assert a.next(3.5) == 4


def test_one_read_at_a_time():
    a = Ahead()
    a.shown(1, 0, WHOLE, now=0.0)
    a.shown(2, 1, WHOLE, now=0.0)
    a.started(a.next(2.0))
    assert a.next(2.0) is None
    assert a.due(2.0) is None
    assert a.state(1) == READING
    assert a.state(2) == WAITING
    a.answered(0, "r")
    assert a.next(2.0) == 1


def test_a_whole_shot_is_not_replaced_by_one_that_read_less():
    a = Ahead()
    a.shown(1, 0, WHOLE, now=0.0)
    assert a.shown(1, 1, TORN, now=1.0) is False
    assert a.shown(1, 2, SKIP, now=1.0) is False
    assert a.next(2.0) == 0
    # a torn one is replaced by anything that read a tooltip
    a.shown(2, 3, TORN, now=0.0)
    assert a.shown(2, 4, TORN, now=1.0) is True
    assert a.shown(2, 5, WHOLE, now=1.5) is True


def test_a_shot_with_no_tooltip_is_never_asked_about():
    a = Ahead()
    assert a.shown(1, 0, SKIP, now=0.0) is False
    assert a.next(10.0) is None
    assert a.due(10.0) is None
    assert a.progress() == (0, 0)
    assert a.state(1) is None


def test_after_a_failure_nothing_more_is_offered_and_the_answers_stay():
    a = Ahead()
    a.shown(1, 0, WHOLE, now=0.0)
    a.shown(2, 1, TORN, now=0.0)
    a.shown(3, 2, WHOLE, now=0.0)
    a.started(a.next(2.0))  # the torn one
    a.answered(1, "torn mended")
    a.started(a.next(2.0))
    a.failed("timed out")
    assert not a.alive
    assert a.reading is None
    assert a.next(99.0) is None
    assert a.due(99.0) is None
    assert a.reads == {1: "torn mended"}
    # marks go away, but for what was read
    assert a.state(1) is None
    assert a.state(2) == READ
    assert a.state(3) is None


def test_pending_names_the_torn_stops_still_waiting():
    a = Ahead()
    a.shown(1, 0, TORN, now=0.0)
    a.shown(2, 1, TORN, now=0.0)
    a.shown(3, 2, WHOLE, now=0.0)
    a.started(a.next(2.0))
    a.answered(0, "r")
    assert a.pending() == [2]


def test_progress_moves_back_when_shots_are_added_and_forward_as_they_are_read():
    a = Ahead()
    a.shown(1, 0, WHOLE, now=0.0)
    a.shown(2, 1, REST, now=0.0)
    assert a.progress() == (0, 2)
    a.started(a.next(2.0))
    a.answered(0, "r", ms=1800)
    assert a.progress() == (1, 2)
    assert a.read_ms == {0: 1800}
    a.shown(3, 2, WHOLE, now=3.0)
    assert a.progress() == (1, 3)
    # the rest is read but carries no mark
    assert a.state(2) is None
