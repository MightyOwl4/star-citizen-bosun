# Feature 014 — Settings sync (mixed FE/account storage)

**Scope:** web · **Status:** specified · **Created:** 2026-07-22

## Why

All settings (theme, font scale, preferences, UEX thresholds) live in
localStorage only — nothing carries across devices. Public
unauthenticated surfaces may grow (e.g. crafting without presets), so
frontend storage cannot simply disappear: it remains the store for
anonymous visitors.

## Rules (user-stated, 2026-07-22)

1. Unauthenticated → settings live on the frontend (localStorage).
2. Authenticated → settings live on Supabase.
3. On authentication, frontend has settings and backend has none →
   transfer them to the backend, then destroy the frontend data.
4. On authentication, backend already has settings → wipe frontend.

Scope split: rules 3/4's handoff dance applies to **theme + font
scale** (the only settings meaningful to anonymous visitors). The
rest (meaningful-rows default, preferred unit, UEX premium/gain
thresholds) go backend **unconditionally** — their surfaces are
auth-gated anyway, so they never need a frontend life.

## First-paint mirror (implementation nuance, honors rule 4)

Theme and font scale apply BEFORE React mounts (index.html boot
script) — truly destroying the FE copy would flash the default theme
on every cold load until the DB answers. The *preference store* is
wiped per the rules; what remains is a **mirror**: a render hint under
the same keys the boot script already reads, always clobbered by the
backend value once the session loads, never read as truth while
authenticated, never migrated twice. Continuous clobbering IS rule 4
applied on every load.

## Functional requirements

- `user_settings` key/value table (plain relational), own-rows RLS.
- A settings provider supplies preferences + theme to the app:
  anonymous from localStorage, authenticated from the account (query
  gated the same way RequireAuth gates on session restore — no
  mid-session value flips).
- Writes go to the active store; authenticated theme/font writes also
  refresh the mirror.
- Handoff on auth: backend empty + FE data present → migrate all FE
  values, then reduce FE to the mirror; backend non-empty → clobber
  the mirror from backend.
- Values are sanitized on read (same guards as today) — a corrupt row
  degrades to the default, never breaks the app.

## Out of scope

- Per-device overrides (font scale is account-global by decision).
- Settings history/merge; last write wins.
