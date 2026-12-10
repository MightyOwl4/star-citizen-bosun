# 052 — Patch watch: tasks

## A. Reader
- [x] A1 title fixture: the 200 sampled threads as test data
- [x] A2 `classifyThread` + `readCycle` + version order, tests over the fixture
- [x] A2b `readOpening` + `confirmRelease`, tests over the nine real LIVE openings (incl. the stale build numbers)
- [ ] A3 forum fetch (one POST, manners, back-off) behind an interface the tests fake

## B. Feed
- [ ] B1 migration 00100: `patch_cycle`, `pu_versions.source`, grants; SQL + RLS audit tests
- [ ] B2 writer: upsert the cycle, insert the release (append-only), idempotent per tick
- [ ] B3 apply to dev

## C. Daemon
- [ ] C1 `harbor.mts`: timers, per-job failure isolation, Sentry, one-shot scripts
- [ ] C2 Dockerfile/compose service for the box, `.env.example`
- [ ] C3 runbook `HARBOR.md` (provision, first reachability check, deploy, update, removing a wrong row)

## D. Web
- [ ] D1 `usePatchCycle` + the quiet line in `PatchBanner` and Settings, tests
- [ ] D2 changelog

## E. Owner
- [ ] E1 boot the instance, run the reachability check
- [ ] E2 `bosun_sync` credentials + deploy key on the box, start the daemon
- [ ] E3 re-run `supabase/roles/bosun_sync.sql` on dev + prod (two new grants)
