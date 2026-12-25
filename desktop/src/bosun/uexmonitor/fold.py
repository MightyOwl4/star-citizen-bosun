"""Any number of new hits as one notice — never a burst. The same
rule as the website's (web/src/lib/uexWatch.ts foldHits): one watch
names itself and its best offer, several are counted together.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Notice:
    title: str
    body: str


def _whole(n: float) -> str:
    return f"{round(n):,}"


def _price(h: dict) -> str | None:
    if h.get("price") is None:
        return None
    unit = f"/{h['unit']}" if h.get("unit") else ""
    return f"{_whole(float(h['price']))} {h.get('currency') or 'aUEC'}{unit}"


def hit_line(h: dict) -> str:
    """What a hit says about itself: "q1000 · 4,200 aUEC/scu · Lorville"."""
    bits = [f"q{h['quality']}" if h.get("quality") is not None else None, _price(h),
            h.get("location")]
    return " · ".join(b for b in bits if b)


def watch_name(w: dict) -> str:
    """A watch in a few words. The desktop has no catalog to name a
    good by: a watch the player named says its name, another its words
    or its quality."""
    if w.get("name"):
        return str(w["name"])
    lo, hi = w.get("quality_min"), w.get("quality_max")
    if lo is not None and hi is not None:
        quality = f"q{lo}" if lo == hi else f"q{lo}–{hi}"
    elif lo is not None:
        quality = f"q{lo}+"
    elif hi is not None:
        quality = f"≤ q{hi}"
    else:
        quality = None
    what = f"“{w['words']}”" if w.get("words") else "a good"
    return " ".join(b for b in (what, quality) if b)


def _many(n: int) -> str:
    return f"{n} new listing{'' if n == 1 else 's'}"


def fold(hits: list[dict], names: dict[int, str]) -> Notice | None:
    if not hits:
        return None
    watches = sorted({h["watch_id"] for h in hits})
    if len(watches) > 1:
        listings = len({h["listing_id"] for h in hits})
        return Notice("Bosun — UEX monitor", f"{_many(listings)} on {len(watches)} watches")
    title = f"Bosun — UEX monitor: {names.get(watches[0], 'a watch')}"
    if len(hits) == 1:
        h = hits[0]
        return Notice(title, " — ".join(b for b in (h.get("title"), hit_line(h)) if b))
    # the best of several: the cheapest offer for sale, the highest bid to buy
    priced = [h for h in hits if h.get("price") is not None]
    buy = hits[0].get("operation") == "buy"
    body = _many(len(hits))
    if priced:
        best = (max if buy else min)(priced, key=lambda h: float(h["price"]))
        body += f", {'up to' if buy else 'from'} {_price(best)}"
    return Notice(title, body)
