# 052 — Patch watch: plan

Spec: `spec.md` (clarified 2026-12-10). Shape: one pure reader, one
feed table, one small daemon on the box, one line in the web app.

## 1. The reader (pure, `tools/data-sync/src/patchwatch.ts`)

- `classifyThread(subject)` → `{ version, channel: 'PTU'|'LIVE',
  audience, rc, build, kind: 'notes'|'hotfix'|'hotfix-central' }` or
  `null` (design docs, tech previews, "[Now Closed]" one-offs).
  Tolerant of the bracket drift seen since 4.2: `[All Wave]`,
  `(All Waves PTU)`, `[Evocati PTU NDA)`, build before or after
  "PTU", `4.7` vs `4.7.0`.
- `readCycle(threads, knownLive)` → the cycle per version (first seen,
  widest audience reached, RC count, latest build, thread id of the
  newest notes) and `release`: the LIVE version newer than
  `knownLive`, if any.
- Accepted only when the thread's author carries the forum's
  Developer badge (every one of the 200 sampled threads does).
- `readOpening(thread)` → `{ version, channel, ltp }` from the first
  text blocks of a thread body: the release sentence (regex over
  "has now been released onto the LIVE Environment", version from the
  sentence, cross-checked with the `VERSION x.y.z-LIVE` token's
  prefix, build digits ignored) and the "Long Term Persistence: …"
  line verbatim (≤ 80 chars, else dropped). Fixture: the nine real
  LIVE thread openings, 4.7 → 4.10.3.
- `confirmRelease(candidate, opening)`: same version (4.10 = 4.10.0)
  and channel LIVE, or it stays a candidate.
- Version order: numeric by dotted part; `4.10` = `4.10.0`.
- Fixture: the 200 real thread titles fetched 2026-12-10, checked in
  as test data — every LIVE release since 4.2 must be found, at the
  right thread, and no PTU/RC title may ever produce a release.

## 2. The feed (`supabase/migrations/00100_patch_cycle.sql`)

- `patch_cycle (version text pk, channel, audience, rc smallint,
  build text, thread_id text, thread_url text, first_seen_at,
  updated_at)`: one row per version in flight or released; public
  read (it is CIG's public calendar), written by the sync role only.
- `pu_versions` gains `source text not null default 'uex'`
  (`'spectrum'` for a forum-declared release). Still append-only.
- `patch_cycle` also carries `candidate_since timestamptz` (a LIVE
  title not yet confirmed by its body) and `ltp text` (CIG's
  persistence line, verbatim).
- Explicit Data API grants; `bosun_sync` gets insert on
  `pu_versions` and insert/update on `patch_cycle`, nothing else new.
- Applied to dev when written; prod through the release workflow.

## 3. The daemon (`tools/data-sync/scripts/harbor.mts`)

One Node process, internal timers, crash-only (all state in the DB):

| Job | Pace |
|---|---|
| patch watch (forum → `patch_cycle`, `pu_versions`) | 10 min; 5 min while an RC is open |
| UEX version poll (second opinion) | hourly |
| game-data sync (`sync --channel LIVE`) | every 3 h |

- Lives in `tools/data-sync` so it shares the toolchain, the Docker
  image, the tests and the existing sync code; 037 lifts it into its
  own package when the roster grows.
- A failed job logs, reports to Sentry (`daemon` environment) and
  waits for its next tick; three consecutive forum failures report
  the watch as blind once, not every tick.
- A LIVE candidate costs one more POST per tick (the thread body)
  until confirmed; unconfirmed for an hour → one Sentry report.
- Request manners: one POST per tick, `User-Agent: bosun-patch-watch
  (+https://sc-bosun.space)`, 20 s timeout, exponential back-off to
  1 h on 4xx/5xx.
- Each job also runs one-shot (`npm run patch-watch`) for testing and
  for a manual catch-up.

## 4. The box (owner-run; runbook in `tools/data-sync/HARBOR.md`)

- t4g.micro, Amazon Linux 2023, no inbound ports but SSH from the
  owner's address (or SSM only); outbound HTTPS + Postgres.
- Docker + compose with `restart: always` as the supervisor: one
  container is the single-instance guarantee, and it keeps the repo's
  rule that dependencies only ever run in containers. (037 named
  supervisord; this is the same job with one less thing to install —
  flagged for the owner, trivially swapped.)
- Code arrives by a read-only deploy key and `git pull`; updates are
  a pull + `docker compose up -d --build`, by hand.
- Secrets in an `.env` on the box only: the `bosun_sync` connection
  string, the UEX token, the Sentry DSN. Nothing owner-level.
- **First check on the box, before anything else**: one request to
  the forum endpoint from the instance's address. If Spectrum refuses
  datacenter addresses, the watch cannot live there and the fallback
  is decided then (spec: guard rails).

## 5. The GitHub crons stay (owner, 2026-12-10)

`pu-version.yml` and `data-sync.yml` keep their schedules for good,
as the net under the box: the box makes Bosun learn in time, the
crons make sure it learns at all if the box is down. Both writers are
idempotent, and 00100 makes `pu_versions` refuse a second spelling of
a patch it already holds ("5.0" after "5.0.0"), so they cannot
disagree into two rows.

## 6. Web

- `usePatchCycle()` beside `usePuVersions()`; `PatchBanner` and the
  Settings patch section gain the quiet line: *"5.0 is in PTU for all
  waves · RC1 since Tuesday"* → CIG's thread. Shown only for a version
  newer than the current LIVE one; gone the moment it releases.
- The patch prompt for a forum-declared release shows CIG's
  persistence line as a quote with the thread link ("CIG: Long Term
  Persistence: Preserved"), worded as CIG's statement.
- No new prompt, no dismiss state: it is one line of text.

## Risks

- Spectrum's web API is unofficial: shape changes → the classifier
  returns nothing and the watch reports blind; UEX carries on.
- A title typo declaring a wrong LIVE version: bounded by "newer than
  current, parses cleanly, Developer badge"; `pu_versions` is
  append-only, so a wrong row is removed by hand (runbook).
