# 061 — plan

- **Database** — migration 00113: `logbook_balance_estimate_daily()`
  → `(day, opening, low, high, closing, movements)`, security
  invoker, EXECUTE for authenticated only. Same one-pass session
  tagging as 00112 for the player's day; a running sum backwards
  from the first reading.
- **Web** — `mergeEstimated` in `lib/insights.ts` puts the estimated
  days in front of the real ones (`BalanceDay.estimated`); the hook
  calls both functions; `BalanceChart` draws the dot and says
  "estimated" in the tooltip; the Wealth tab's lead, legend line and
  table mark them.
- No desktop change.
