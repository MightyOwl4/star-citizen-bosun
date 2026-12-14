# 059 — plan

## Database (migration 00110, dev and prod)

Three read-only functions, `language sql stable security invoker`
(RLS on `logbook_events` already limits rows to the caller; the
`user_id = auth.uid()` filter is there for the index), `search_path`
empty, EXECUTE revoked from public/anon, granted to authenticated:

- `logbook_balance_daily()` → `day date, opening, low, high, closing
  bigint, readings int` — UTC days, one row per day with a reading.
- `logbook_ship_counts()` → `ship text, boardings bigint, borrowed
  bigint, last_at timestamptz` — `borrowed` = boardings with an owner.
- `logbook_place_counts()` → `code text, arrivals bigint, last_at`.

Aggregates on the server: 90 days of events pass the 1000-row cap.

## Web

- `lib/insights.ts` — pure: `topSlices` (top 7 + Other), the ore and
  earner aggregations, the balance scales.
- `lib/api/insights.ts` — the three RPC hooks; `useRefinedTotals`
  (yields with their order's `captured_at`, paged); earners come from
  `useTrades`.
- `components/Charts/` — hand-drawn SVG, no chart library: `PieChart`
  (donut, legend, hover tooltip), `BalanceChart` (line, low–high band,
  crosshair tooltip). Eight categorical colours per theme darkness,
  checked with the dataviz validator against each theme's surface;
  "Other" is a neutral. Every chart sits above a table of the same
  numbers.
- `pages/LogbookPage.tsx` (+ one file per tab under
  `pages/logbook/`), route `/logbook/:tab`, `/logbook` → wealth.
- `LogbookEvents` (Raw data): kind select, from/to dates, page
  numbers with an exact count — the RefinementLogView pattern.
- AuthMenu entry; LogbookChip → `/logbook`; Settings → Logbook loses
  the list and gains the pointer.

## Tests

- DB: the three functions as two users (own rows only), anon refused.
- Web: `insights` lib; the page's tabs and empty states; Settings
  section without the list.
