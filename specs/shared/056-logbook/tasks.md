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

- [x] F1 The daily prune. *Built differently*: not a systemd timer
      with its own commands, but a fourth job of the harbor daemon
      (`scripts/harbor.mts`, `src/logbook-prune.ts`, pace
      `HARBOR_PRUNE_HOURS`, default 24) — the box takes it with the
      next web release by itself, as it takes every other change, and
      nothing has to be typed on the box.
- [ ] F2 **Owner**: migration 00104 on prod (with its `_migrations`
      row), then `supabase/roles/bosun_sync.sql` re-run on the owner
      connection of dev and prod for the `logbook_prune` grant. Until
      then the box's prune fails with "permission denied" and says so
      after three days; nothing else is affected.

## G. Proof

- [ ] G1 A live session by the owner on dev: consent, telemetry
      helper, a flight between two stations, a purchase; the chip
      shows it.
- [ ] G2 Import of the owner's past sessions on dev; counts compared
      with the research note's (transfers, sales).
- [x] G3 Security read-through (2026-12-13), what leaves the machine
      against the spec's closed list:
      - every event kind sent is on the list (server check constraint,
        desktop `KINDS`, parser test over the whole fixture set); the
        owner's year of logs (389 files) yields nothing off it;
      - a handle that is not the player's appears in two payload
        fields only: `transfer.counterparty`, `ship_*.owner`. Found and
        fixed: with no login line in a log the player's OWN handle
        would have gone out as a ship's `owner` — now no owner is named;
      - the ship's name in `ship_*` is the channel's text, so a ship
        another player renamed carries that name (covered by the
        boarding exception; noted);
      - entity ids, account id, geid, kiosk search text, party and
        friend notices, transfer REQUESTS: never matched (negative
        fixtures);
      - telemetry: loopback only, one figure decoded; found and fixed:
        gRPC would have honoured an `http_proxy` from the environment —
        the proxy is now switched off for the channel;
      - server: no insert/update/delete grant on either table, owner
        select only, anon nothing, the box role may prune and cannot
        read; not in `mcp_read`, lenses, orgs or share reads;
      - not covered here: the built exe (B1), and a live session (G1).
