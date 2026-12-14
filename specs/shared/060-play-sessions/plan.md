# 060 — plan

## Desktop (release 0.5.3)

- `parse.py`: `session` events — `started` from the tagless
  "Log started on" line (its own needle in the byte prefilter),
  `ended {clean: true}` from `<SystemQuit>`. `LogParser.end_session(at)`
  gives `ended {clean: false}` when the session is still open.
- `gamelog.feed_lines` notes the stamp of the last stamped line it
  saw (`parser.last_at`) — the stamp only, the line is not read.
- `LogFollower`: a replaced log ends the previous session at its last
  line. `backfill.parse_file`: a file that ends open is ended at its
  last line. Same key either way, so live + import store one event.
- `session` joins the location-and-balance group; `CONSENT_VERSION`
  2; consent and Settings wording.
- Import marker versioned (`imported_v` = 2): old logs are read once
  more; keys make everything but the session events a no-op.

## Database (00111, dev and prod)

- `session` joins the kind check.
- `logbook_tz()` — the caller's saved zone if Postgres knows it, else
  UTC (`user_settings`, key `timezone`).
- `logbook_sessions()` — start, end (event, else last event before the
  next start), day in the caller's zone, whether an end was sent.
- `logbook_balance_daily()` replaced, same shape: day by session, else
  by local date.
- `logbook_playtime_daily()` — day, sessions, seconds, longest.
- All security invoker; EXECUTE for `authenticated` only.

## Web

- `TimezoneSync`: saves `Intl…timeZone` to `user_settings.timezone` at
  a new sign-in (tracked by `last_sign_in_at` in localStorage) and
  whenever none is saved. Settings → Account shows it.
- Logbook: `session` kind and words; Wealth monitor's "today" and
  labels follow the player's day; Playtime tab with a bar chart.
- Wording: Settings → Logbook, Privacy, Capture.
