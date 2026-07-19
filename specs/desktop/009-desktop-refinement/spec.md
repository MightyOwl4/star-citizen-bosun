# 009 — Desktop refinement: sign-in UI, file feed, scan log

## Why

Post-launch (2026-07-19), the desktop app is the only bridge from the
live game to production — and it still greets users with a CLI
incantation for login and gives no account of what it has sent. Before
public builds (the /capture page promise), the daily-driver flow must
be self-explanatory.

## What

1. **Sign in from the UI.** No obscure commands: the main window (and
   tray) show the auth state and offer Sign in with Discord / Google —
   the same PKCE loopback flow `bosun.login` runs, driven by buttons.
   Sign out included. The CLI stays as a fallback.
2. **Feed a screenshot file.** A "Scan screenshot…" picker (multi-file)
   and drag-and-drop onto the window run the exact hotkey pipeline on
   saved images. Serves tests, second-PC setups, and obscure captures.
   (Competitive note, user-relayed: the El Guapo warchest does ONLY
   framed-screenshot feeding — Bosun does live capture AND loose
   files, so we are sailing ahead.)
3. **In-app scan log.** A persistent record (local SQLite ledger,
   ~/.bosun/ledger.sqlite) of what was scanned and what reached the
   server: time, source (hotkey/file), station, order/row counts,
   outcome (pushed / dismissed / error). Shown newest-first in the
   main window, survives restarts.

## Out of scope (recorded)

- Public installer/onboarding polish (own feature when builds go out).
- Log sync to the cloud — the scan log is local observability.
- Editing/deleting log entries.
