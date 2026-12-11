# 052 — Patch watch: tasks

## A. Reader
- [x] A1 title fixture: the 200 sampled threads as test data
- [x] A2 `classifyThread` + `readCycle` + version order, tests over the fixture
- [x] A2b `readOpening` + `confirmRelease`, tests over the nine real LIVE openings (incl. the stale build numbers)
- [x] A3 forum fetch (one POST, manners, back-off) behind an interface the tests fake

## B. Feed
- [x] B1 migration 00100: `patch_cycle`, `pu_versions.source`, grants; SQL + RLS audit tests
- [x] B2 writer: upsert the cycle, insert the release (append-only), idempotent per tick
- [x] B3 apply to dev

## C. Daemon
- [x] C1 `harbor.mts`: timers, per-job failure isolation, Sentry, one-shot scripts
- [x] C2 Dockerfile/compose service for the box, `.env.example`
- [x] C3 runbook `HARBOR.md` (provision, first reachability check, deploy, update, removing a wrong row)

## D. Web
- [x] D1 `usePatchCycle` + the quiet line in `PatchBanner` and Settings, tests
- [x] D2 changelog — in the 0.20.1 entry (the release that carries 00100; the box starts right after)

## E. Owner
- [ ] E1 boot the instance, run the reachability check
- [ ] E2 `bosun_sync` credentials + deploy key on the box, start the daemon
- [ ] E3 re-run `supabase/roles/bosun_sync.sql` on dev + prod (two new grants)
