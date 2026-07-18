# 004 — tasks

- [x] T01 migration 00013 item identity + enrich precedence fix
- [x] T02 migration 00014 crafting tables + presets schema
- [x] T03 scmdb source module (fetch + extract + tests)
- [x] T04 db writes + fingerprints (items identity, blueprint fab types)
- [x] T05 hosted migrate + --force re-sync + REST verification
- [x] T06 web hooks (slots/options/modifiers/properties/stats/presets)
- [x] T07 Library table page with filters
- [x] T08 details page: sliders (snap/free), modifiers, stats, presets
- [x] T09 tests (pipeline scmdb fixture; web craftQuality + suites)
- [x] T10 browser E2E (library → details → snap → preset roundtrip)

Follow-ups:
- [ ] T11 map property keys ↔ item_stats keys for absolute base→crafted
      product stat deltas (scmdb-style green columns)
- [ ] T12 have/need + add-to-wishlist on details page (wishlist feature)
- [ ] T13 slot options with alternatives (data currently single-option;
      revisit if scmdb dumps grow them)
- [ ] T14 presets in dev RLS → OAuth lockdown list (feature 006)
