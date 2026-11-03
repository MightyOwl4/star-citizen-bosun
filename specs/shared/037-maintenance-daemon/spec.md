# 037 — Maintenance daemon: the harbor watch

**Status**: DRAFT 2026-11-03, awaiting review · **Scope**: new infra
(one small AWS instance) + supabase (notify triggers, one scoped
role) + web (retire `OrgLensShareSync`) + tools (job code shares the
sync toolchain). Born from three threads converging: the GitHub
Actions scheduler degradation (~7h cron drift, daily feeds losing
days — the user decided to solve scheduling off-GH), the reconciler
write-smell review (2026-11-03, see memory `reconciler-write-smell`:
org link payloads are written by every awake owner's client, racing),
and the sunset of an idle t2.micro freeing a small AWS budget.

## What & why

Bosun's premise — free to use, therefore nearly free to serve — ruled
out server-side compute at design time. Two costs of that ruling have
now been paid in the field: **timed jobs** ride a degraded third-party
scheduler, and the **org share-link reconciler** multiplies writes
across awake owner sessions because no single reliable writer exists.

The harbor watch is one always-on process on one small instance that
takes over exactly the work that needs *reliable time* or a *single
writer* — and nothing else. It is not a server in the product sense:
no client ever talks to it, it holds no state of its own, and the
trust model of 022 is untouched.

## The two-tier doctrine (locked 2026-11-03, do not re-litigate)

- **Tier 1 — private holdings → contributions: client-side forever.**
  What leaves a member's inventory is computed on the member's own
  signed-in client, under their RLS, full stop. The daemon never
  reads private holdings and never computes exposure from them.
- **Tier 2 — pool → org link payloads: server-eligible.** Inputs
  (`org_contributions`, org lenses and rules) are already org-visible
  materialized rows. The daemon runs the SAME TypeScript engine
  (`lensExposure`, `contributionsToStock`) — never a SQL port, never
  a duplicated allocator — as the single writer of org share-link
  payloads. `OrgLensShareSync` is deleted, not guarded.

## Job roster

| Job | Trigger | Replaces |
|---|---|---|
| Game-version sync | internal timer, ~6h | GH cron (drifting) |
| UEX price run + market.yml | internal timer, daily | GH cron (loses days) |
| DB backups (prod+dev → S3) | internal timer, daily | GH OIDC job |
| scmdb crafting refresh | internal timer, ~daily | home-side manual runs |
| Org link payload refresh | `LISTEN/NOTIFY` fast path + sweeps | every awake owner's client |
| Cleanup sweeps | internal timer, daily | nothing (new) |
| Reconciler watchdog | internal timer, hourly | nothing (new) |

Cleanup sweeps (read-delete, each idempotent): expired invites,
consumed one-off share links past a grace window, aged `sync_runs`,
plus whatever the watchdog's findings add over time.

Reconciler watchdog (read-only): write-rate per reconciled table,
rows rewritten suspiciously often (`updated_at` churn at identical
quantities), staleness distribution of live payloads. Findings go to
a table the admin console can chart; pathological churn alerts via
Sentry. The watchdog observes tier 1 — it never corrects it.

## Architecture decisions (locked in discussion, 2026-11-03)

1. **A daemon, not cron.** One Node process owns internal timers for
   the timed jobs and a `LISTEN` loop for the event-driven one. OS
   cron is not used; "scheduled" means the daemon's own clock.
2. **Postgres is the queue.** Triggers `NOTIFY` on pool changes with
   keys only (org id — never data; data is re-read from tables at
   process time, so a stale or forged notification can only cause a
   harmless re-check). The daemon holds one session-mode (direct,
   non-pooled) connection for `LISTEN`.
3. **Durability by sweep, not by broker.** Full reconcile sweep on
   boot, periodic safety sweep on an internal interval, NOTIFY as the
   fast path between. A missed signal costs one sweep interval of
   freshness, never correctness — every job is required to be
   idempotent / fixed-point, which is also what makes replays free.
4. **No SQS (or any broker) now.** It has no producer: events are
   born in Postgres and the consumer sits next to Postgres. It earns
   its place only when a producer outside the database appears
   (Discord bot, second box); the daemon's wake→sweep→rest loop is
   indifferent to what woke it, so that refactor stays cheap.
5. **Supervision is boring.** supervisord (user's pick; systemd
   acceptable) runs exactly ONE instance — the supervisor is the
   single-writer guarantee — with restart-always and backoff.
   Crash-only design: all state in the DB, the process is disposable.
6. **Least privilege per job.** The daemon's roles follow the
   existing scoped-credential rule: tier-2 gets read contributions /
   lenses + write org link payloads; timed jobs keep their existing
   scoped roles (`bosun_sync` etc.); nothing holds the owner URL.
7. **Freshness trade accepted.** Org links trail the pool by up to
   the sweep/notify latency (~minutes) instead of an awake owner's
   ~1.5s. The shared page already shows "as of"; the changelog notes
   the change when it ships.

## Non-goals

- No tier-1 compute, ever (see doctrine).
- No client-facing endpoints; the daemon is invisible to the web app.
- No horizontal scaling, no queues, no containers-on-ECS ceremony —
  one box, one process, one supervisor.
- Not a Supabase replacement for anything currently working: the
  degraded GH crons are *replaced*; working flows only move when the
  move deletes a problem (org link racing).

## Open questions (for clarify, before plan)

1. **Instance**: t4g.micro (ARM, ~$6/mo on-demand, less reserved) is
   the default recommendation — confirm, or name the surviving
   instance if the t2.micro is reused instead of sunset.
2. **Code home**: `tools/daemon/` beside data-sync (shares its
   Docker/TS toolchain) vs a new top-level `daemon/` — the engine
   import path from `web/src/lib` needs a decision either way
   (workspace package vs build-time copy; the `shared/` package is
   the stated home for cross-app contracts).
3. **Backups hand-off**: daemon takes over the S3 dumps and the GH
   workflow is deleted, or GH stays as a redundant second writer?
4. **Cadences**: org-link safety sweep interval (default 5 min),
   cleanup retention windows (invites, burned links, sync_runs).
5. **Sentry**: reuse the existing project with a `daemon` environment
   tag, or a separate project?
6. **Alerting path**: Sentry only, or also the Discord webhook the
   release workflows already use?
