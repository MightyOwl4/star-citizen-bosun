# 055 — tasks

## A. Database (the boundary)

- [x] **A1** Migration 00101: `mcp_grants` + RLS (owner select /
  delete) + explicit grants + the 10-grant cap trigger.
- [x] **A2** `mcp_grant_create`, `mcp_grant_user` (executable by no
  API role), last-used stamp throttled to a minute.
- [x] **A3** Read functions: `mcp_my_materials`, `_wishlist`,
  `_fleet`, `_locker`, `_presets`, `_history` — own rows only, row
  ceilings with `truncated`.
- [x] **A4** Smoke as the real roles (anon with good / bad / revoked
  / foreign token; authenticated user B against A's grants; direct
  insert refused; cap). Wire into the tools test run.
- [x] **A5** Apply to dev; apply to prod with its `_migrations` row.

## B. MCP

- [x] **B1** Token in: Worker header, stdio `BOSUN_TOKEN`; never
  logged, never cached.
- [x] **B2** `ledger.ts` — RPC client, one method per read function;
  tests with a fake fetch (token goes in the body, public key in the
  header, no cross-request cache).
- [x] **B3** Tools `my_materials` (summary + filters), `my_wishlist`,
  `my_fleet`, `my_locker`, `my_presets`, `my_history`; names joined
  from the catalog. Listed only with a token.
- [ ] **B4** `what_can_i_craft` and `my_shortfall` — **held back,
  needs a decision.** The web's rules behind them (free stock by box,
  lens locks, wishlist allocation, coverage) are ~1,900 lines across
  `freeOf`, `lensExposure`, `wishlistAllocation`, `wishlistResolve`,
  `craftUses`. A hand copy that size would drift. Options: share the
  web's pure modules with the MCP at build time, or keep the chat on
  raw rows with the "held is not free" warning it has now.
- [x] **B5** Bad / revoked token answers in one clear line.
- [x] **B6** Know-how: signed-in instructions (no separate `ledger`
  guide topic — the rules ride in the instructions and tool notes).
- [ ] **B7** Per-token rate limit.
- [x] **B8** README: signed-in setup for each client.
- [x] **B9** Owner: `wrangler deploy`.

## C. Web

- [x] **C1** `lib/api/connections.ts` — list, create, revoke.
- [x] **C2** Settings → Connections tab: list, new (token shown
  once, copy, per-client paste lines), revoke; the disclosure text.
- [x] **C3** `/mcp` page section; privacy page statement.
- [x] **C4** Tests in `web/tests/`.

## D. Close

- [x] **D1** End-to-end on dev from Claude Code: connect, ask the
  Zeus question, revoke, confirm it is cut off.
- [ ] **D2** Security read-through against 038's checklist.
- [x] **D3** Changelog entry (with the release that carries it).

## As built (2026-12-12) — where it differs from the plan

- **One door, not six.** `mcp_read(token, section, args)` is the only
  anon-executable function; sections are materials, wishlist,
  presets, fleet, locker, history, whoami. Fewer objects for the RLS
  audit to whitelist, one place the grant is checked.
- **Revoke deletes the row** — no `revoked_at`.
- **Names are joined in the Worker**, the database returns uuids.
- **B7 (rate limit) not done** — needs a Cloudflare binding and a
  deploy; a looping agent is bounded only by the client today.
- **Found on the way:** hosted Supabase default-grants EXECUTE on new
  functions to `anon`; `revoke … from public` does not remove it.
  00101 names the roles. ~45 older functions are anon-executable on
  dev and prod for the same reason — a separate hardening migration,
  awaiting the owner's go.

## After the first real use (2026-12-12)

- [x] **E1** `my_blueprints` — have / not have. The owner's first
  signed-in chat proposed crafting a Durango he has no blueprint for:
  the chat saw materials, fleet and wishlist but not the fact that
  decides whether a craft is possible. Migration 00103 adds the
  `blueprints` section to `mcp_read` (uuids of `blueprint_flags.owned`,
  nothing else); the tool answers have (default-unlocked or marked
  owned) / not have, and for the latter the mission count with a
  pointer to scmdb.net. The signed-in instructions tell the chat to
  call it before proposing any craft. With no marks at all the tool
  says that "not have" proves nothing.
- [ ] **E2** Mission NAMES for a blueprint not held — Bosun stores
  only `unlocking_missions_count`; the names would need the mission
  data in Krovax's mirror.
- [ ] **E3** Owned / not-owned on `fitting_candidates` rows when
  signed in, so the check is not a second call.
