# 006 — Accounts & auth lockdown

Status: IN PROGRESS 2026-07-18 (this feature is the rollout gate —
no public registration before it ships).

Clarifications (2026-07-18): dev-user data is DROPPED, not migrated —
the user starts clean on their real account. Both providers (Discord
AND Google) are configured up front; login UI ships with two buttons.

## What & why

Bosun goes public only when a random registered user can never read
or write another user's data — and can never touch the shared game
catalog. Today the hosted DB runs deliberately-open dev policies
pinned to a single dev user; that posture must be replaced wholesale
before the first stranger signs up.

- Users register/sign in on the web app with an existing identity
  (Google or Discord). No email/password accounts — nothing for us
  to store, leak, or reset.
- The desktop app signs in as the same account via the system
  browser: the user authorizes once, the app keeps working without
  ever seeing credentials.
- Every user's records (holdings, compositions, craft presets,
  refinery orders) are theirs alone: invisible and immutable to
  everyone else. The game catalog stays world-readable.
- The dev-mode user and its openly-writable data are removed.
- An RSI handle is a display/verification concern, not a login:
  RSI has no public OAuth, so handle linking comes later via
  profile verification (out of scope here).

## Functional requirements

- FR-060: registration + sign-in on web via Google and Discord only.
- FR-061: all user-data tables enforce row ownership — a user can
  CRUD exactly their own rows; unauthenticated visitors can write
  nothing anywhere.
- FR-062: game-data tables remain publicly readable; their writes
  stay restricted to the sync pipeline (CI-held scoped credentials).
- FR-063: desktop app authenticates via browser-based authorization
  (no credentials typed into the app), persists the session locally,
  and pushes as the signed-in user.
- FR-064: dev user, dev policies, and dev write grants are gone from
  the hosted DB when this ships; existing dev data is deleted or
  migrated to the owner's real account.
- FR-065: an automated audit proves the sandbox: CI fails if any
  public table lacks RLS or carries an unexpected write grant.
- FR-066: public profiles (item 5 of the vision) are NOT part of
  this feature; the schema merely must not preclude them.

## Non-goals

Public profiles, RSI handle verification, rate limiting beyond
platform defaults, account deletion/GDPR tooling (needed before wide
launch, tracked as follow-up), multi-device session management UI.
