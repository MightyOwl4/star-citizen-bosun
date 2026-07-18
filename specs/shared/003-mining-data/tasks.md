# 003 — tasks

- [x] T01 migration 00011: material scalars + odds/deposit tables + RLS
- [x] T02 source.ts schema extensions (nullish-tolerant)
- [x] T03 normalize.ts: scalars onto MaterialRow; extractMiningData with
      dedupe + dangling-row drops (counted)
- [x] T04 db.ts: inserts + material fingerprint extension
- [x] T05 cli.ts wiring + counts in log
- [x] T06 tests (normalize + db round-trip)
- [x] T07 hosted migration (out-of-band via new `npm run migrate`) +
      --force re-sync + REST verification

Follow-ups:
- [ ] T08 web ore-reference view (Strata-card equivalent) using
      materials scalars + element codes (shared/vocab)
- [ ] T09 orefinder view: "where do I mine X" from
      material_location_odds (+ deposit composition detail)
- [ ] T10 ingest `methods`, `areas`, `harvestable_setup` branches
- [ ] T11 uex_prices blocks (already in the same payloads) — trade data
