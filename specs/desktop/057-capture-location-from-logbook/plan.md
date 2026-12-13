# 057 — plan

## Database (`supabase/migrations/00105_logbook_place_sightings.sql`)

- `game_place_codes` grows by 39 tied codes (upsert; `RR_CRU_L1` gets
  its slug).
- `logbook_place_sightings (user_id, code, location_uuid, hits,
  first_at, last_at)`, primary key on the first three; RLS own-select,
  `grant select` to `authenticated` only.
- `logbook_place_seen(p_code, p_location)` — SECURITY DEFINER, the only
  way in: signed-in only, refuses the `#<number>` stand-in and a
  location no build knows, answers 0 without keeping anything for a
  code the curated list ties, caps a player at 2000 rows (counted in
  the function), else hits + 1.
- `logbook_clear()` also deletes the caller's sightings.
- Functions revoked by name from `public, anon, authenticated`, then
  granted to `authenticated`.

## Desktop

- `bosun/logbook/places.py` — `Places` (curated, seen; `resolve`:
  curated first, else most hits, a tie is no answer), `fetch` (curated
  codes tied through the current build's location slugs; own
  sightings), `report`, `located` (the capture's location field: the
  logbook wins, a differing screen read is kept as `alt`), `note`.
- `LogbookService` — follows where the player stands (`arrived` sets
  the code, `left` clears it; a re-read of the session counts),
  `here()` → location uuid or None, `place_confirmed(uuid)` (counts at
  once locally, queues the report), `_sync_places` every 30 min and
  when sightings wait; lists cached in `logbook_kv['places']`. Only
  with the *Location and balance* switch on.
- `app.py` — refinery scan: the station is replaced after the read;
  box scan: the logbook goes before the header strip and the
  remembered place; after a push, `place_confirmed` unless the place
  came from the logbook.
- Dialogs — refinery: a note beside the station; boxes: a `logbook`
  location state (caution when the header read another place);
  confirming it unchanged keeps it the logbook's.

## Review of sightings (owner, by hand)

```sql
select s.code, l.name, l.slug, count(*) players, sum(s.hits) hits
from logbook_place_sightings s
join lateral (select name, slug from locations where uuid = s.location_uuid
              order by game_version_id desc limit 1) l on true
group by 1, 2, 3 order by 1, hits desc;
```

Clear pairs go into `game_place_codes` by migration; the same
migration deletes the sightings of the codes it ties.
