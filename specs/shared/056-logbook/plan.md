# 056 — Logbook: plan

*Agreed 2026-12-13. Spec: `spec.md` (agreed).
Evidence for every line format named here: `docs/research-telemetry.md`.*

## Shape

```
Game.log ──┐
           ├─► desktop: read → allow-list parse → local logbook (SQLite, for ever)
telemetry ─┘                                          │ consent on, signed in
                                                      ▼
                              Supabase: logbook_events (90 days) + logbook_state (current)
                                                      │
                                   web: location + balance chip, Settings → Logbook
harbor box: daily prune ──────────────────────────────┘
```

Three parts, shippable in this order: database → desktop → web. The
web part needs a web release; the desktop part a desktop release.

## 1. Database (`supabase/migrations/00104_logbook.sql`)

- **`logbook_events`** — `id bigint identity`, `user_id uuid` (→
  auth.users, cascade), `occurred_at timestamptz`, `kind text` (check:
  the closed list — `location`, `balance`, `ship_boarded`, `ship_left`,
  `ship_called`, `ship_stored`, `item_moved`, `cargo_left`, `purchase`,
  `sale`, `commodity_trade`, `ore_sale`, `transfer`,
  `commodity_listing`), `payload jsonb`, `event_key text` (the
  desktop's own id for the event), `received_at timestamptz default
  now()`. Unique `(user_id, event_key)` — a resend is a no-op. Index
  `(user_id, occurred_at desc)` and `(occurred_at)` for the prune.
- **`logbook_state`** — one row per user: `location_code`,
  `location_at`, `landed boolean`, `balance bigint`, `balance_at`,
  `ship_class`, `ship_at`. Not history; never pruned.
- **`game_place_codes`** — `code text primary key`, `name text`,
  `location_slug text null`. Game data, public read, owner-curated:
  the game's location codes (`RR_P6_LEO`, `Stanton1_Lorville`) are not
  in the wiki feed. Seeded with the six pairs measured so far. An
  unknown code shows on the web as the code itself.
- **`logbook_append(p_events jsonb)`** — security invoker RPC for
  `authenticated`: validates each event (kind on the list, payload an
  object under a size cap, `occurred_at` not in the future and not
  older than 90 days), inserts with `on conflict do nothing`, and
  moves `logbook_state` forward from the newest `location`, `balance`
  and ship events in the batch (never backward: an older event does
  not overwrite a newer state). Batch cap 500.
- **`logbook_clear()`** — deletes the caller's events and state.
- **`logbook_prune(p_batch int default 5000)`** — deletes events with
  `occurred_at < now() - interval '90 days'`, returns the count;
  execute granted to `bosun_sync` only (added to
  `supabase/roles/bosun_sync.sql`).
- **RLS**: owner-only select on both logbook tables; no direct insert,
  update or delete policies — writes go through the three functions.
  A per-user ceiling as a BEFORE INSERT trigger (the 038 pattern, not
  a policy subquery): events beyond 200 000 are refused.
- **Grants by name** (`revoke … from public, anon, authenticated`,
  then grant to `authenticated` / `bosun_sync`), and the anon-execute
  check of RELEASING.md on dev and prod. `rls-audit` whitelist gains
  the three functions under their roles; no new anon function.
- Account deletion already cascades from `auth.users`.

## 2. Desktop (`desktop/src/bosun/logbook/`)

New package, no change to capture, OCR or the existing pushes.

- **`sources/gamelog.py`** — follows `Game.log`: opens read-only with
  shared access, polls for growth (1 s), detects the reset on game
  start (file shrank or was recreated) and starts over. On app start
  with consent on, reads the current file from its beginning, so the
  location is known without waiting for the next move. Path:
  auto-detected from the launcher's library folder and the default
  install paths, overridable in Settings.
- **`parse.py`** — an ALLOW-LIST of line types, one small pure
  function each, returning a typed event or nothing:
  - `Update Inventory Location` + `RequestLocationInventory` →
    `location` (code, landed)
  - `You have joined / left channel '<ship> : <owner>'` → `ship_boarded`
    / `ship_left`. The owner's handle is compared with the local
    player's: equal → own ship, no handle in the event; different →
    `owner` carries the handle (the second named exception). The
    `<handle> has joined the channel …` lines about OTHER people
    boarding are not on the list.
  - `SetVehicleSpawningInformations` + ATC name → `ship_called`;
    `STOWING ON UNREGISTER` → `ship_stored`
  - `Inventory Mgmt Request Queued` with an item and an action →
    `item_moved`
  - `FillUnstowRequest … Entities: N` → `cargo_left`
  - `SendShopBuyRequest` + `RmShopFlowResponse result[Success]` →
    `purchase`
  - `SendShopSellRequest` + `RmShopFlowResponse result[Success]
    type[Selling]` → `sale`
  - `SendCommoditySellRequest` / `SendCommodityBuyRequest` →
    `commodity_trade` (direction, `resourceGUID` = the catalog's
    material uuid, SCU, box split, total; unit price when buying). A
    success writes no response line, so the event is dropped if a
    `RmToken_CommodityTransactionResponse … Error` follows within a
    few seconds, and kept otherwise.
  - `OnRefineryRequest` → `ore_sale` (same error rule; named `refinery_order` until 00109 — the line is ore sold at a refinery, a work order writes none)
  - the HUD notices `"<handle> has sent you:\n<n> aUEC"` and `"You
    sent <handle>:\n<n> aUEC"` (`SHUDEvent_OnNotification … Added
    notification`, two lines) → `transfer` (direction, amount,
    counterparty). The ONLY parser that reads another player's
    handle. `"<handle> wants to send you …"` is a request, not on the
    list.
  - `AddPlayerCommodityItem` → `commodity_listing` (one event per
    terminal opening; identical consecutive listings collapsed)

  **A line whose type is not on the list is never parsed** — it is
  matched against the list's prefixes and discarded. No handle other
  than the local player's is ever extracted; the local handle is used
  to filter and is not put into any event. Kiosk `Search Text` is not
  on the list.
- **`sources/telemetry.py`** — a client for the game's local stream
  (`127.0.0.1:2942`), reconnecting with back-off while the game is
  not running. Reads ONLY `actor.uecBalance` (→ `balance`, on change)
  and the vehicle class while seated (corroborates the ship); every
  other field is ignored at decode. States for the UI: off / on but
  no game / delivering.
  - *Dependency decision*: `grpcio` + `protobuf` (two new runtime
    dependencies, ~15 MB in the exe) against a hand-rolled HTTP/2
    reader on `h2`. **Recommendation: `grpcio`**, with a vendored
    minimal `.proto` holding only the fields read — the wire format
    ignores the rest, and the full community-derived proto stays out
    of the repo.
- **`backfill.py`** — the import of past sessions: lists
  `<install>\LIVE\logbackups\Game Build(*).log`, runs each file
  through the SAME parser, writes to the local store with event keys
  derived from the file and line (so a second import adds nothing),
  in a background thread with progress and cancel. Offered once after
  Agree and as a Settings button. ~1.2 GB on the owner's machine: the
  prefix filter is applied on raw bytes before any decoding.
- **`store.py`** — two tables in the existing local SQLite
  (`ledger/db.py` migration): `logbook_events` (the same shape, plus
  `sent_at`) and `logbook_state`. Kept for ever; a "Clear local
  logbook" button in Settings.
- **`push.py`** — a worker thread: unsent events, oldest first, in
  batches of 200 through `logbook_append` on the shared REST client
  (signed-in user's token, as the box and refinery pushes do); marks
  them sent on success; skips events older than 90 days (they stay
  local). Runs every 30 s and on a new `location` or `balance` event.
  Offline or signed out: nothing is lost, it waits.
- **`telemetry_setting.py`** — detection and the helper, Windows
  registry only (`winreg`, stdlib): reads
  `HKCU\Environment\GRPC_CLIENT_SERVER_ENABLED`; the helper writes or
  removes that one value and broadcasts the settings-changed message.
  Nothing under the game's folders is touched.
- **Consent and settings** (`config.py`, `ui/`):
  - settings `logbook_consent` (unset / agreed / declined),
    `logbook_location_balance`, `logbook_inventory_purchases`,
    `game_log_path`;
  - a one-time dialog at start while `logbook_consent` is unset — the
    spec's text, Agree / No; closing it is No. Neither source is
    opened before Agree;
  - a "Logbook" group in the Settings dialog: the two switches, the
    list of what is sent, last event time per source, the telemetry
    state with the helper button, the log path, Clear local logbook;
  - the consent version is stored; a longer event list in a later
    release asks again.
- **Tests** (`desktop/tests/logbook/`): parser tests on real lines
  from the research captures with the owner's handle replaced and
  every other player's line kept as a NEGATIVE case (must yield
  nothing); log-reset following; push batching against a fake
  transport; consent gating (no file opened while unset or declined).

## 3. Web

- `web/src/lib/api/logbook.ts` — state, history page (location
  events), counts per kind, clear. Query keys under `logbook`.
- **The chip**: current location and balance in the app header for a
  signed-in player with a `logbook_state` row — "Lorville · 14 min" /
  "10.0M", each with its age; absent otherwise. The balance is always
  visible and short — one decimal at most, trailing zero dropped
  (11.3M, 900k, 50.4k, 742) — with the exact figure and "aUEC" in the
  tooltip. One pure formatter, tested.
- **Settings → Logbook**: the history newest first, 100 a page
  (`useLogbookEvents(kind)`, an infinite query over time-then-id
  order; `eventWords` puts each kind in words, place names from
  `game_place_codes`, else the code), a filter by kind offering only
  the kinds that hold something, counts of the stored kinds, "Bosun keeps 90 days", Delete logbook.
- Privacy page and the desktop download page: what is read, sent and
  kept, in the consent question's words.
- Tests in `web/tests/` for the api module, the chip and the section.

## 4. Harbor box

A daily job of the harbor daemon calling `select logbook_prune()` in a
loop until it returns 0, as `bosun_sync` (built as a daemon job, not
the separate systemd timer first planned: the box updates itself from
releases, so nothing is installed by hand). `supabase/roles/bosun_sync.sql`
is re-run once on the owner connection for the new grant (owner).

## Decisions (owner, 2026-12-13)

1. `grpcio` + `protobuf` for the telemetry client.
2. Balance always visible in the header, in the short form.
3. Boarding someone else's ship IS logged, with the owner's handle.
4. A transfer keeps the other party's handle.
5. Order: database and desktop first — the first desktop release
   collects behind the consent question — then the web release that
   shows it.

## Risks

- **The log format is CIG's and unversioned.** Every parser is a
  separate, tested function, and an unreadable line yields nothing.
  A patch can silence an event; the Settings "last event per source"
  line is how the player (and we) notice.
- **`grpcio` in a PyInstaller exe** has known packaging quirks; the
  first task builds an exe with it before anything depends on it.
- **The telemetry port and proto are undocumented** (LIVE 4.10.3; the
  5.0 PTU reportedly moves the switch to a console variable). The
  detection covers "off" as the normal case.
- **A second machine** (two PCs, one account): event keys are built
  from the event's content (time, kind, payload), not from the
  machine, so the same real event read on two machines is stored
  once. (The first draft of this note said the opposite.)
