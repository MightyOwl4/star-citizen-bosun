# 057 — tasks

- [x] T1 Migration 00105: curated codes, sightings table,
      `logbook_place_seen`, `logbook_clear` extended; tests in
      `tools/data-sync/tests/logbook.test.ts`, audit lists updated.
- [x] T2 `bosun/logbook/places.py` with tests.
- [x] T3 `LogbookService`: current place, sightings, list sync.
- [x] T4 Both captures take the logbook's location; dialogs say so.
- [x] T5 README, privacy page, release notes.
- [x] T6 Migration on dev and prod (with the `_migrations` row),
      function privileges checked on both.
- [x] T8 Every refinery tied (migration 00106, on dev and prod): the
      seven gateways, Checkmate, Orbituary (and Gaslight). 20 of 20.
- [x] T9 Found while checking the refineries against past sessions:
      65 of 101 past refinery orders had no current place. The log
      line's first `Landing` value is sticky (the last landing area,
      repeated through a whole flight), so a return to the same
      station read as "no change". The parser now compares with the
      place it last saw: all 101 orders have a place, and the repeated
      "left" events are gone.
- [ ] T7 **Owner**: a capture at a curated station (no read needed),
      one at an untied place (the second capture there needs no pick),
      and one where the banner disagrees.
