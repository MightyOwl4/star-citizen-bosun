# 039 — tasks (dependency order)

- [x] T1 engine: `LensRuleSpec` fields (`subjectUuids`, `subjectCategory`,
      `allBut`, `quantityScope`), `categoryBySubject` param, matching.
- [x] T2 engine: `each` scope — keep loop resets its counter per
      canonical subject.
- [x] T3 engine: `all-but` include — protected withhold at chain
      position (reserve mechanism), remainder exposed, one ruleIndex.
- [x] T4 engine: unit guard — total/all-but over unit-mixed match
      no-ops with a trace marker.
- [x] T5 tests: byte-identity corpus; all-but suite (basic, protected,
      ×each, windowed); each suite (multi-material, razor case);
      subject suites (multi-uuid, category, canon); unit guard.
- [x] T6 migration `00079_lens_rule_grammar.sql`: 4 columns in,
      applied: audit (test replay) + hosted dev + ledger row; PROD
      deliberately waits for the release promote (the column drop is
      breaking for the running 0.9.0 client — the promote job replays
      unrecorded migrations right before the deploy, which is the
      migrate-and-deploy-together the plan requires),
      backfill, `subject_uuid` out, checks; apply audit → dev → prod
      + `_migrations` ledger rows.
- [x] T7 api: `lenses.ts` row↔spec mapping + save path + types.
- [x] T8 ui: `SubjectPicker` (everything | category | materials chips).
- [x] T9 ui: `QuantityControl` (up-to/all-but, total/each, mixed-unit
      scope lock + hint).
- [x] T10 wire LensesPage (editor rows, preview callers pass category
      map).
- [x] T11 wire OrgLenses (RuleEditor, preview callers).
- [x] T12 thread `categoryBySubject` through every `lensExposure`
      caller (LensShareSync, OrgLensShareSync included).
- [x] T13 full suite, changelog entry (minor release).
