# 005 — tasks

- [x] T01 migration 00015 (orders + yields, dev RLS) + hosted apply
- [x] T02 extraction contract (models, Field statuses, extractor
      Protocol + factory, ~/.bosun config with provider tokens)
- [x] T03 local-ocr backend: two-pass OCR (frame → per-panel zoom +
      CLAHE), pure-geometry layout, lazy tesseract re-reads
- [x] T04 validation: vocab matching, tier snapping, arithmetic,
      digit-run segmentation, order-number inference
- [x] T05 vision-api backend (anthropic + openai-compatible, mocked
      tests proving backend-agnostic validation)
- [x] T06 vocab fetch/cache from shared catalog
- [x] T07 sync push (upsert orders, merge yields, skip+count unresolved)
- [x] T08 CLI + fixtures + tests (11 fast + 2 golden; goldens pin the
      floor: exact where provable, flagged where degraded)
- [x] T09 GUI wiring (hotkey → capture → confirm dialog → push)
- [x] T10 web panel + transfer flow (holdings merge, cSCU→SCU)
- [x] T11 E2E: CLI push of Ruin fixture → panel → transfer → holdings
      (verified in browser; test transfer reverted)

Follow-ups:
- [x] T12 LIVE hotkey run on host (`make dev`) — user, with the game
      (2026-07-18: SUCCESS — Ruin Station, 3 completed orders, all 7
      yield rows exact on first working capture at native 5K2K; host
      lacks tesseract → re-read made gracefully optional)
- [ ] T13 native 5K2K PNG fixtures + a deliberate off-angle/glare one;
      then perspective rectification if needed
- [ ] T14 confirm-dialog polish: screenshot crop preview per cell,
      destination picker in-dialog, dark theme via shared tokens
- [ ] T15 "ready" notifications from ETA (desktop toast)
- [ ] T16 logistics/in-transit concept (transferable to ship, lossable)
- [ ] T17 provider settings UI; UEX user_refineries_jobs_add push
- [ ] T18 specializations via UEX refineries API (where-to-refine)
- [ ] T19 footer-noise pruning at native res: live capture surfaced
      phantom rows ("2253 cSCU YIELD", "// RESULTS 02") that carried
      numbers, so the no-material-AND-no-yield prune kept them; they
      were correctly red-flagged and skipped on push, but should not
      reach the dialog (e.g. also prune UNMATCHED material when the
      quality snaps to no tier constant)
- [x] T20 order-number instability — RESOLVED 2026-07-19 after live
      data loss proved terminal order numbers are POSITIONS that
      renumber on collection (a new order captured as #2 merged into
      the old #2 and overwrote its colliding Stileron q681 row; data
      hand-repaired). Migration 00017 dropped the
      (user,location,order_number) uniqueness; identity is the row id
      and push matches panels to orders by content fingerprint (the
      (material,quality) yield-key set): transferred match → skip,
      live match → update + adopt number, same number with zero
      overlap → new record, never a merge. Discard button remains the
      manual escape hatch
