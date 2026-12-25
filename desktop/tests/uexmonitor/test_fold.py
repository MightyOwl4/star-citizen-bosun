from bosun.uexmonitor.fold import Notice, fold, hit_line, watch_name


def hit(**over) -> dict:
    return {"id": 1, "watch_id": 7, "listing_id": 5001, "title": "WTS Iron 1000q",
            "operation": "sell", "quality": 1000, "price": 4200, "unit": "scu",
            "currency": "aUEC", "location": "Lorville", **over}


NAMES = {7: "Iron q1000"}


def test_nothing_new_is_no_notice() -> None:
    assert fold([], NAMES) is None


def test_one_hit_names_the_listing() -> None:
    assert fold([hit()], NAMES) == Notice(
        "Bosun — UEX monitor: Iron q1000", "WTS Iron 1000q — q1000 · 4,200 aUEC/scu · Lorville")


def test_a_dozen_hits_of_one_watch_are_one_notice_with_the_best_offer() -> None:
    hits = [hit(id=i, listing_id=5000 + i, price=5000 - i * 50) for i in range(12)]
    assert fold(hits, NAMES) == Notice(
        "Bosun — UEX monitor: Iron q1000", "12 new listings, from 4,450 aUEC/scu")


def test_for_listings_that_want_to_buy_the_best_is_the_highest() -> None:
    hits = [hit(operation="buy", price=3000),
            hit(id=2, listing_id=5002, operation="buy", price=3900)]
    assert fold(hits, NAMES).body == "2 new listings, up to 3,900 aUEC/scu"


def test_several_watches_are_counted_together_and_a_listing_on_two_watches_once() -> None:
    hits = [hit(), hit(id=2, watch_id=8), hit(id=3, watch_id=9, listing_id=5003)]
    assert fold(hits, NAMES) == Notice("Bosun — UEX monitor", "2 new listings on 3 watches")


def test_a_hit_without_price_or_quality_says_what_it_has() -> None:
    assert hit_line(hit(price=None, quality=None)) == "Lorville"
    two = [hit(price=None), hit(id=2, listing_id=2, price=None)]
    assert fold(two, NAMES).body == "2 new listings"
    # the server sends numerics as text now and then
    assert hit_line(hit(price="4200.00")) == "q1000 · 4,200 aUEC/scu · Lorville"


def test_a_watch_is_named_by_its_name_then_its_words_then_its_quality() -> None:
    assert watch_name({"name": "Big iron", "words": "iron"}) == "Big iron"
    words = {"name": None, "words": "defiance core", "quality_min": 900}
    assert watch_name(words) == "“defiance core” q900+"
    assert watch_name({"quality_min": 900, "quality_max": 1000}) == "a good q900–1000"
    assert watch_name({"quality_max": 500}) == "a good ≤ q500"
    assert watch_name({"quality_min": 1000, "quality_max": 1000}) == "a good q1000"
    assert watch_name({}) == "a good"
    # a watch removed since the names were read
    assert fold([hit(watch_id=99)], NAMES).title == "Bosun — UEX monitor: a watch"
