# 072 UEX monitor — tasks

In dependency order. `[P]` = can run beside its neighbours.

## A. Database

- [x] T1 Migration 00128: `uex_feed_listings`, `uex_watches`,
      `uex_watch_hits`, `user_tiers`, `uex_feed_state`; RLS; explicit
      grants; cascades.
- [x] T2 Triggers on `uex_watches`: count by tier, pace by tier,
      expiry set and clamped.
- [x] T3 `claim_tier()`: settle the exact sources for "signs of use"
      and "desktop days" (plan, verify 3), then write it. Never
      lowers.
- [x] T4 `run_uex_watches()` with the trims, and the look-back used
      when a watch is saved. Execute revoked by name; granted to the
      box role.
- [x] T5 Database tests: filters, cursor, pace, expiry, caps, tier
      flag, trims; RLS smokes as `authenticated`.
- [x] T6 Audits: `rls-audit` lists, `export-my-data`, `audit-066`
      deletion. Full tools suite (the audit only runs there).
- [ ] T7 Apply 00128 to hosted dev and prod; check the anon-execute
      list on both. **Dev done 2026-12-25** (anon list unchanged, only
      `claim_tier` open to signed-in players, the box role can run the
      matcher). Prod waits until the web tab has run against dev, so a
      change the tab asks for is still an edit and not a second
      migration.

## B. Harbor box

- [x] T8 `src/uex-feed.ts` (pure) + tests: mapping, what is kept,
      new-vs-known.
- [x] T9 `src/uex-feed-run.ts` + `feedTick` in `harbor.mts`, pace
      from the environment, failure notices.
- [x] T10 The box role's grants in its script; HARBOR.md. The
      migration grants them itself where the role exists (it does on
      dev), so the owner's re-run of the role script is a fallback.
- [ ] T11 After the release that carries it: watch the box's log for
      a day — new rows per tick, no gaps — and record it in the spec.

## C. Web

- [x] T12 [P] `lib/uexWatch.ts` + tests: summary, link parser, link
      builder, too-broad check, time left.
- [x] T13 [P] `lib/api/uexWatches.ts`: queries, mutations, unseen
      count, tier, feed state.
- [x] T14 `UexMonitorView` on `/trade/monitor`: tier line, list,
      form, paste-a-link, hits, Renew, Open in UEX. Tests.
- [x] T15 `UexMonitorNotifier`: in-app notice, browser notification
      behind its permission button, the counts on the menu and tab.
- [x] T16 Privacy page; `commitment.test.ts` still green (no new
      package, no outside host beyond UEX links).
- [x] T17 Docs: guide, Trade reference (new tab), Privacy/your-data.
- [ ] T18 Changelog 1.1.0, naming what is newly kept and read.

## D. Desktop

- [x] T19 [P] `uexmonitor/fold.py` + tests.
- [x] T20 `uexmonitor/client.py`, `service.py`; setting (off by
      default) and quiet period in `config.py` and Settings; tray
      click opens the tab; overlay line. Tests.
- [ ] T21 **Owner, on the gaming machine:** a notification with the
      game running, borderless and full screen (plan, verify 1).
- [x] T22 Docs: the setting's reference page, the tray and overlay
      pages; `desktop/CHANGELOG.md`.

## E. Acceptance (owner)

- [ ] T23 A watch for a common good hits within its pace on prod;
      the hit opens on UEX; Open in UEX shows the same filters.
- [ ] T24 A lapsed watch stops and Renew restarts it.
- [ ] T25 Tier line reads right on the owner's account; a fresh
      account gets 3 watches and no immediate pace.
