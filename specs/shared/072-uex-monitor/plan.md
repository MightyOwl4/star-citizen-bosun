# 072 UEX monitor — plan

How the spec is built. Four parts: the database (which does the
matching), the harbor box (which reads the feed), the web tab, the
desktop notifier. They ship in that order; each is useful to test
before the next exists.

## Shape

```
UEX feed ──1/min──▶ harbor box ──new rows──▶ uex_feed_listings
                         │
                         └─ select run_uex_watches()   (database function)
                                   │  due watches × rows since their cursor
                                   ▼
                             uex_watch_hits  (owner's rows)
                                   ▲
              web tab (reads while open)   desktop app (reads every minute)
```

The box never reads a watch and never writes a hit: it inserts feed
rows and calls one function. Matching happens inside the database,
under the function's own rights. Clients never read the feed table;
a hit carries a copy of what it shows.

## Database (one migration, 00128)

### Tables

- **`uex_feed_listings`** — what the box saw. `seq` (identity, the
  cursor everything else uses), `listing_id` (UEX's, unique), `slug`,
  `title`, `operation`, `uex_item_id`, `id_category`,
  `id_star_system`, `unit`, `price`, `currency`, `quality`,
  `location`, `listed_at`, `seen_at`. The seller's name is not taken.
  No grant to `anon` or `authenticated`. Kept 48 hours.
  - The cursor is **our own `seq`, not UEX's id or date**: UEX
    approves listings minutes to hours after their date, so a
    listing can enter the feed below its top (measured). "New" means
    "an id the table does not hold".
  - Only `type = item` rows with `operation` sell or buy are kept;
    sold-out rows are skipped at ingest.
- **`uex_watches`** — `id`, `user_id`, `name` (≤ 40, optional),
  `uex_item_id` (nullable), `item_uuid` (nullable, Bosun's own id for
  the label and the picker), `words` (≤ 60, nullable), `operation`
  (`sell`|`buy`), `quality_min`, `quality_max`, `price_max`,
  `id_star_system`, `pace_min` (1, 15, 30, 60), `expires_at`,
  `created_at`. Where the watch stands — `cursor_seq`, `checked_at` —
  is its own table, **`uex_watch_state`** (owner may read, nobody may
  write): the owner has every verb on a watch, and a cursor the owner
  could move would let a watch be re-run or its pace be skipped.
  Checks: an item or words is present; words alone are at least 3
  characters; ranges are ordered. RLS: owner only, all four verbs.
- **`uex_watch_hits`** — `id`, `watch_id` (cascade), `user_id`,
  `listing_id`, the shown copy (`slug`, `title`, `quality`, `price`,
  `unit`, `currency`, `location`, `listed_at`),
  `found_at`, `seen_at`. Unique `(watch_id, listing_id)`. RLS: owner
  selects, and updates `seen_at` only (column grant).
- **`user_tiers`** — `user_id` primary key, `tier` (1–3),
  `reached_at`. Owner selects; nobody writes it but the function
  below. A missing row is tier 1.
- **`uex_feed_state`** — one row: `read_at`, `ok`, `new_rows`,
  `oldest_listed_at`. Readable by signed-in players: the tab's "last
  read 40 s ago" and "UEX is not answering".

Every table carries its explicit Data API grants (grant hygiene);
`user_id` references cascade so a deleted account leaves nothing.

### Rules kept by the database

- **Watch count by tier** — a BEFORE INSERT trigger on
  `uex_watches` (the 038 pattern: caps are triggers, never policy
  subqueries): 3 / 10 / 20.
- **Pace by tier** — the same trigger, on insert and update:
  `pace_min = 1` needs tier 3.
- **Expiry** — the trigger sets `expires_at = now() + 7 days` on
  insert and clamps it on update to at most 7 days ahead, so Renew is
  a plain update the client cannot stretch.
- **Tier is a flag** — `claim_tier()`, security definer, callable by
  `authenticated`, takes no argument: it works the caller's
  conditions out, raises the row if a higher tier is met, never
  lowers it, returns the tier and what the next one takes. The web
  tab calls it on opening; the insert trigger calls it before
  counting. Conditions:
  - tier 2: account ≥ 28 days old, holds a holding / stash item /
    wish / ship, and rows of its own changed in ≥ 2 of the last 4
    weeks (from `holding_history` and the tables' own timestamps —
    exact sources in T3);
  - tier 3: in each of the last 4 weeks, ≥ 2 days with a logbook
    `session` event; or, for an account without logbook events, ≥ 2
    days with a desktop-origin row (the History channel of scans and
    box syncs).

### The matcher

`run_uex_watches()` — security definer, EXECUTE revoked by name
`from public, anon, authenticated` (hosted grants it by default),
granted to the box's role only. One call:

1. picks the watches that are due: not expired, and
   `checked_at + pace_min` is past;
2. inserts hits: feed rows with `seq > cursor_seq` that answer the
   watch (item id equal when set; every word of `words` found in the
   title, case-blind, `%` and `_` escaped; operation equal; quality
   and price inside the bounds when set, a listing without a quality
   never answers a quality bound; star system equal when set), `on
   conflict do nothing`;
3. moves each due watch's `cursor_seq` and `checked_at`;
4. trims: hits older than 48 hours, hits beyond 200 a watch, feed
   rows older than 48 hours.

A new watch starts with `cursor_seq` at the feed's current top, so
it announces what arrives from now on. (The first build also showed
"what matches right now" by a one-off look-back when the watch was
saved; removed 2026-12-26 by migration 00130, which also restarts a
renewed lapsed watch at the feed's top.)

Cost, from the measurement: about 230 new feed rows a day. A due
watch scans the rows since its cursor — a handful — through the
`seq` index. Per call the work is (due watches) × (a few rows).

## Harbor box (`tools/data-sync`)

- `src/uex-feed.ts` (pure): map a raw listing to a feed row, drop
  what is not kept, tell the new ids from the known ones.
- `src/uex-feed-run.ts`: one tick — GET `marketplace_listings` with
  the app token, insert the new rows, write `uex_feed_state`, call
  `run_uex_watches()`.
- `scripts/harbor.mts`: a fifth job, `feedTick`, every 60 s
  (`HARBOR_FEED_SEC`, 0 = off). The known-id set lives in memory,
  seeded from the table at start, so a normal tick writes only what
  is new. Failures follow the box's rules: log, wait for the next
  turn, one notice after a run of failures and one when it recovers;
  never take the other jobs down.
- The box's database role gains: insert/select on
  `uex_feed_listings`, update on `uex_feed_state`, execute on
  `run_uex_watches`. Nothing on watches, hits or tiers.
- HARBOR.md: the job, its switch, and the role's new grants (the
  owner re-runs the role script — 4 eyes).
- No GitHub cron twin: a minute pace cannot run there. With the box
  down the tab says how old the last read is.

## Web

- `lib/uexWatch.ts` (pure, tested): the watch's one-line summary;
  `parseUexLink(url)` → fields + the list of parts ignored;
  `uexSearchLink(watch)` and `uexListingLink(slug)`; the too-broad
  check; time left and "about to lapse".
- `lib/api/uexWatches.ts`: watches (list, save, pause = expire now,
  renew, remove), hits per watch, mark seen, `claim_tier`, feed
  state. Unseen count: one head-count query, refetched every 60 s
  while the page is visible **and** the player has an active watch —
  a read, not a write, the same shape the logbook already uses.
- `pages/UexMonitorView.tsx` on `/trade/monitor`, third tab of
  Trade: tier line, the watches, the form (item picker over the
  goods that have a UEX id, words, sell/buy, quality, price, system,
  pace), paste-a-link, hits under each watch, Renew, Open in UEX.
- `app/UexMonitorNotifier.tsx` in the layout: when the unseen count
  rises, a notice in the app, and a browser `Notification` when the
  player allowed it (asked from a button on the tab, never on load).
  No service worker, no push subscription.
- The count on the Trade menu entry and on the tab.
- Privacy page: watches, hits and the tier are named under what
  Bosun keeps; the feed under what it reads.

## Desktop

- `bosun/uexmonitor/` — `client.py` (the owner's unseen hits through
  the existing PostgREST client), `fold.py` (pure: hits → one title
  and one line), `service.py` (a timer, 60 s, only while signed in
  and the setting is on; remembers the last hit id it announced in
  the state file, so a restart does not repeat).
- `config.py` / Settings: **UEX monitor notifications**, off by
  default; a quiet period between two notifications (minutes, 0 by
  default).
- Tray: `notify()` exists; `messageClicked` opens the tab in the
  browser (a click the player made). Overlay: one line per folded
  notification.
- Commitment guards: nothing new is read from the machine or sent
  from it; the guard tests stay as they are and must stay green.

## Tests and audits

- `rls-audit.test.ts`: the new tables in the closed lists; the two
  functions in the right execute lists (`claim_tier` authenticated;
  `run_uex_watches` nobody on the API).
- `export-my-data.test.ts`: watches, hits and the tier are in the
  file. `audit-066.test.ts`: a deleted account leaves none of them.
- A database test file for the matcher and the triggers: every
  filter, the cursor, pace and expiry, the caps, the flag never
  falling, the trims. RLS smokes run as `authenticated`, not as the
  owner.
- Web: `uexWatch.test.ts` (parser against the verified parameter
  list, builder round-trip), the view, the notifier.
- Desktop: fold, service (no call when off or signed out), config.

## To verify while building

1. **Windows and a running game** — does a tray notification show
   over the game in the owner's display modes, or does "do not
   disturb" hold it? Decides how much the docs lean on the overlay.
2. **The feed on a busy day** — the measurement is from a holiday.
   The box logs new rows per tick from day one; a patch day is the
   real test (the slack is 200-fold today).
3. **Tier sources** — that `holding_history`'s channel tells desktop
   writes apart for every desktop push kind.
4. **The look-back on save** — that showing current matches does not
   read as "these are new".

## Order and releases

1. Migration + database tests; to hosted dev and prod on writing
   (additive, nothing reads it yet).
2. Box job, dark: it fills the feed and runs the matcher over zero
   watches. Ships with a web release (the box follows web tags); the
   owner re-runs the role script.
3. Web tab → **web 1.1.0** (a minor, titled). Release notes name
   what Bosun newly keeps and reads.
4. Desktop notifier → the next desktop release (with the overlay
   setting already waiting on main).

Docs with each: a guide ("Watch the UEX marketplace"), the Trade
reference page's new tab, the desktop setting's page, Privacy.
