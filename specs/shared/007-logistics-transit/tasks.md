# 007 — tasks

- [x] T01 Migration 00019_logistics_transits.sql (transits +
      transit_cargo, post-00016 RLS, authenticated grants); apply to
      local compose DB.
- [x] T02 RLS audit whitelist: AUTH_WRITE += transits, transit_cargo;
      tools suite green against the extended chain (28 tests).
- [x] T03 Web types + query key + pure helpers (lib/logistics.ts) with
      unit tests.
- [x] T04 Hooks: useTransits / useCreateTransit / useCompleteTransit /
      useLoseTransit (lib/api/logistics.ts); logic covered via the
      pure-helper tests, hooks stay thin.
- [x] T05 Materials sub-tabs: /materials/:tab routing, tab bar,
      Holdings tab = existing content.
- [x] T06 LogisticsView: active grid + closed muted list + actions
      (Complete, Discard w/ confirm) + component smoke test.
- [x] T07 NewTransitDialog: means/carrier/origin/destination + picks
      from holdings at origin, validated quantities.
- [x] T08 Refinery → transit: useTransferOrderToTransit + panel toggle
      (storage | transit destination).
- [ ] T09 00019 applied to hosted ✓; browser E2E pending (user-run):
      create manual transit (holdings shrink at origin), complete it
      (holdings grow at destination), lose one (history row), refinery
      order → transit.

## Follow-ups (not this feature)

- [ ] F1 Carrier validation once fleet management exists.
- [ ] F2 Partial completion / partial loss.
- [ ] F3 Loss statistics over `lost` records.
- [ ] F4 Desktop-side awareness of transits (e.g. capture cargo scans).
