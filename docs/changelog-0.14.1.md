# Bosun 0.14.1 — Out of the box

*2026-11-16* · patch on 0.14.0 (spec 043)

## Boxes

- The by-box selector is its own small dialog, laid over the transfer
  box or the trade dialog, titled with the row it serves ("Gold q864 ·
  which boxes leave", the holding's boxed total on the right). The
  popover it replaces sat inside the dialog's scrolling row list and
  got clipped on rows further down. Clicks inside the selector, and on
  its own shade, close only the selector; the transit or trade behind
  it stays open with its takes intact.
- The lock line in the Materials table is the exact number again: the
  "+0.6 bound" suffix added in 0.14.0 is gone from the cells and the
  totals (with three figures and the hard chip it made a cell sprawl).
  A held cell is now clickable: it opens a claims dialog that lists
  every holding of that tier (every tier from the Total cell) — location,
  quality, held, the boxes as glyphs, what your plans lock (pledges
  and org custody as the loud chip), what the lock pins beyond its
  number (bound), what may leave, and which boxes those are; a holding
  without usable boxes says "by quantity (boxes unknown / stale)". The
  foot sums the tier and the last line reads "2.202 of 3.702 SCU may
  leave · 0.6 bound in locked boxes".

## Under the hood

- Dependencies brought current — the dependabot backlog, applied in
  one pass, exposed surfaces first: web react 19.3, react-router 8.5
  (closes a high advisory), supabase-js 2.119, TanStack Query 5.107,
  vite 8.3, Sentry 11 (`sendDefaultPii` became `dataCollection`, set
  to collect neither user info nor cookies — the same no-tracking
  posture as before), jsdom 31, jest-dom 7. Catalog MCP worker: zod
  4.6.7 (closes a high advisory, array memory exhaustion), `@hono/mcp`
  0.3.5 — redeployed with this release. Tools: zod 4.6.7, pg 8.23.
  Desktop: PyQt6 6.12, pytest 9.2, rapidfuzz 3.14.6, ruff 0.17.4.
  Actions: setup-uv 10.3.3, action-gh-release 3.0.4,
  configure-aws-credentials 6.3.0. `/mcp` joins dependabot's watch.
  Vitest stays on 4.1 across the repo; the 5.0 move (mock defaults,
  Vite peer) is a pass of its own.
