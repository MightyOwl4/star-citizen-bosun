# 056 — Logbook: tasks

Dependency-ordered. Each task ends with its own tests green; commits
are feature-sized. Nothing here is released without the owner asking.

## A. Database

- [x] A1 `supabase/migrations/00104_logbook.sql`: `logbook_events`,
      `logbook_state`, `game_place_codes` (+ seed: the six measured
      pairs), the ceiling trigger, RLS (owner select only), grants by
      name.
- [x] A2 `logbook_append`, `logbook_clear`, `logbook_prune`; prune
      grant in `supabase/roles/bosun_sync.sql`.
- [x] A3 Tests in `tools/data-sync/tests/logbook.test.ts`: append is
      idempotent on `event_key`; state only moves forward; kind and
      size checks; another user cannot read or clear; prune takes only
      what is older than 90 days; anon can call nothing.
      `rls-audit` whitelists updated.
- [x] A4 Applied to dev 2026-12-13 (with its `_migrations` row); anon
      execute there is still the three, `logbook_prune` is executable
      by no API role. NOT on prod yet. Prod follows the usual rule when the
      owner says so.

## B. Desktop — sources and parsing

- [ ] B1 Packaging spike: `grpcio` in the dependency set (done,
      1.86.0, imports in the container), an exe built with it, a
      trivial call from the exe. **OPEN — needs the owner**: the exe is
      a host build (`make build-win`). If `grpc` does not load in the
      exe the app still runs: the import is lazy and Settings then
      reads "this build cannot read it"; the log side is unaffected.
- [x] B2 `logbook/parse.py`: the allow-list, one pure function per line
      type, typed events. Fixtures: real lines from the captures with
      the owner's handle replaced; every other-player line as a
      negative case.
- [x] B3 `logbook/sources/gamelog.py`: follow, reset on a new session,
      path auto-detection + setting.
- [x] B4 `logbook/sources/telemetry.py`: reconnect; the states.
      *Built narrower than planned*: no proto in the repo and no
      `protobuf` dependency — the response is walked as raw wire format
      down the one path to the balance (30 lines, tested), and the
      seated ship class is NOT read: the ship channel in the log
      already names the ship.
- [x] B5 `logbook/telemetry_setting.py`: detect, set, unset (registry
      value under the user's environment only).

## C. Desktop — keeping and sending

- [x] C1 Local store: `logbook_events` / `logbook_kv` in the SQLite
      ledger (migration v3), event keys, clear. Keys are a hash of
      time + kind + payload, so a session read live and imported later
      is the same events.
- [x] C2 `logbook/push.py`: batches through `logbook_append`, marks
      sent, skips older than 90 days, waits when offline or signed
      out.
- [x] C3 `logbook/backfill.py`: import of `logbackups`, idempotent,
      background with progress and cancel.

## D. Desktop — consent and settings

- [x] D1 Settings keys; the consent dialog (nothing is opened before
      Agree; closing is No); the import question after Agree.
- [x] D2 Settings → Logbook group: two switches, what is sent, last
      event per source, telemetry state + helper, log path, import
      button, clear local logbook.
- [x] D3 Wiring in `app.py`: start/stop with the switches, no effect
      on capture or the existing pushes. Test: consent unset or
      declined → no file opened, no socket opened.
- [x] D4 README section; `desktop/CHANGELOG.md` entry when a release
      is asked for.

## E. Web (after the desktop collects)

- [x] E1 `lib/api/logbook.ts` + query keys; the short-number formatter
      (11.3M / 900k / 50.4k) with tests.
- [x] E2 Header chip: location with age, balance with age; absent
      without a state row.
- [x] E3 Settings → Logbook: location history, counts, "90 days",
      delete.
- [x] E4 Privacy page and desktop page texts — including the two
      named exceptions (transfer partners' handles, owners of ships
      boarded).

## F. Harbor box

- [ ] F1 The daily prune timer: unit file + install commands, handed
      to the owner to run; `bosun_sync.sql` re-run on the owner
      connection (owner).

## G. Proof

- [ ] G1 A live session by the owner on dev: consent, telemetry
      helper, a flight between two stations, a purchase; the chip
      shows it.
- [ ] G2 Import of the owner's past sessions on dev; counts compared
      with the research note's (transfers, sales).
- [ ] G3 Security read-through: what leaves the machine, checked
      against the spec's closed list and the two exceptions.
