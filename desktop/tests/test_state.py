"""Persisted app state (042): the last confirmed box-scan location."""

from bosun.state import last_box_location, load_state, remember_box_location, save_state


def test_last_box_location_round_trips(tmp_path):
    p = tmp_path / "state.json"
    assert last_box_location(p) is None
    remember_box_location("LORVILLE", "uuid-1", p)
    assert last_box_location(p) == ("LORVILLE", "uuid-1")
    remember_box_location("RUIN STATION", "uuid-2", p)
    assert last_box_location(p) == ("RUIN STATION", "uuid-2")
    assert load_state(p)["last_box_location"] == {"name": "RUIN STATION", "uuid": "uuid-2"}


def test_state_tolerates_junk_and_missing_files(tmp_path):
    p = tmp_path / "state.json"
    p.write_text("not json")
    assert load_state(p) == {}
    assert last_box_location(p) is None
    save_state({"last_box_location": {"name": "", "uuid": "x"}}, p)
    assert last_box_location(p) is None
    assert load_state(tmp_path / "nope" / "state.json") == {}


def test_the_startup_skipped_notice_can_be_hidden_for_good(tmp_path):
    from bosun.state import hide_startup_skipped, startup_skipped_hidden

    p = tmp_path / "state.json"
    assert startup_skipped_hidden(p) is False
    remember_box_location("RUIN STATION", "u-1", p)
    hide_startup_skipped(p)
    assert startup_skipped_hidden(p) is True
    # the other remembered things are untouched
    assert last_box_location(p) == ("RUIN STATION", "u-1")


def test_the_captures_age_rule_is_put_to_the_player_once(tmp_path):
    from bosun.state import accept_captures_age_rule, captures_age_rule_known

    p = tmp_path / "state.json"
    assert captures_age_rule_known(p) is False
    remember_box_location("RUIN STATION", "u-1", p)
    accept_captures_age_rule(p)
    assert captures_age_rule_known(p) is True
    assert last_box_location(p) == ("RUIN STATION", "u-1")
