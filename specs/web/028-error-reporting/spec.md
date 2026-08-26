# 028 — Error reporting: Sentry + domain invariants

**Status**: draft 2026-08-26 · **Scope**: web (desktop later, if ever) ·
the privacy page has promised Sentry since 2026-07-19; nothing is wired.

## Why

Bosun's worst bugs so far were *silent*: a holding lost its slot mix on
equip and the ship page simply rendered lower numbers (0.6.2); the
`item_ports` request 400'd on big fleets and the page just reloaded on
focus (0.6.0). Nothing crashed, nothing was logged, the user found both
by squinting. Two things are missing:

1. **A place where errors land** — runtime crashes, failed RPCs,
   failed queries — with the release they came from.
2. **The habit of treating impossible data as an error** — a row shape
   the domain says cannot exist is reported like an exception, then
   the UI degrades gracefully as it does today.

## Ubiquitous language

- **Report** — one event sent to Sentry: an exception, or an
  *invariant breach* with context.
- **Invariant** — a fact the domain guarantees ("a crafted holding has
  a slot mix"); a breach is data the app can display only by guessing.
- **Release** — the `web-X.Y.Z` tag; every report names one.

## What gets reported

- **Crashes**: uncaught exceptions and unhandled rejections; render
  errors caught by a root error boundary (which also replaces the white
  page with a readable "something broke — reload / report" panel).
- **Failed reads and writes**: any TanStack query or mutation that
  ends in error (one hook at the cache level, not per call site). The
  PostgREST error message and the *query key* go along; row payloads
  do not.
- **Invariant breaches** (first set, extend as found):
  - a crafted holding (its item has a blueprint with slots) with no
    `holding_slot_qualities` rows — the 0.6.2 bug class;
  - a `fleet_loadout` row whose `holding_id` points nowhere, or whose
    linked holding is not aboard that ship;
  - a holding whose `location_uuid` matches no location and no ship;
  - a share payload without `game_version`;
  - a `recorded_build` that `patchOf` cannot parse.
  Each breach is reported **once per session per key** (dedup), never
  per render, and never changes what the user sees: the fallback
  behaviour stays exactly what it is today.

## What does NOT get sent

- No PII flag (`sendDefaultPii: false`), no session replay, no
  performance tracing, no breadcrumbs of user input.
- No user id, handle or email. The report carries: release, browser,
  route path (not query strings), stack, the invariant name + the ids
  needed to find the row (holding id, ship id, slug).
- Supabase URLs are scrubbed of their query strings before sending
  (they carry filters like `user_id=eq.…`).
- Nothing is sent when no DSN is configured (local dev, CI, forks).

## Where it shows

- Privacy page: the existing "Error reports" bullet becomes accurate —
  name exactly the fields above; "may use" → "use".
- Error boundary panel: plain words, a reload button, and the event id
  so a Discord report can quote it.
- Settings → Account: an "error reporting" line stating it is on and
  what it sends (no toggle in v1 — it is the only diagnostics channel
  and sends no personal data; revisit if anyone asks).

## Non-goals

- No desktop (Python) reporting in this feature.
- No alerting rules, no issue triage tooling beyond Sentry's own.
- No "report a bug" form — Discord stays the contact.

## Prerequisites (user)

- A Sentry project (React platform), free tier. Its DSN as
  `VITE_SENTRY_DSN` in Vercel (production + preview) and in the local
  `web/.env`. CI and `.env.example` keep it empty.
- Optional: a Sentry auth token as a GitHub secret if source-map upload
  is wanted (readable stacks). Without it, reports still work, stacks
  are minified. Recommended but not blocking.
