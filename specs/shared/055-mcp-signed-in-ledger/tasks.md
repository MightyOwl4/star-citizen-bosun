# 055 — tasks

## A. Database (the boundary)

- [ ] **A1** Migration 00101: `mcp_grants` + RLS (owner select /
  delete) + explicit grants + the 10-grant cap trigger.
- [ ] **A2** `mcp_grant_create`, `mcp_grant_user` (executable by no
  API role), last-used stamp throttled to a minute.
- [ ] **A3** Read functions: `mcp_my_materials`, `_wishlist`,
  `_fleet`, `_locker`, `_presets`, `_history` — own rows only, row
  ceilings with `truncated`.
- [ ] **A4** Smoke as the real roles (anon with good / bad / revoked
  / foreign token; authenticated user B against A's grants; direct
  insert refused; cap). Wire into the tools test run.
- [ ] **A5** Apply to dev; apply to prod with its `_migrations` row.

## B. MCP

- [ ] **B1** Token in: Worker header, stdio `BOSUN_TOKEN`; never
  logged, never cached.
- [ ] **B2** `ledger.ts` — RPC client, one method per read function;
  tests with a fake fetch (token goes in the body, public key in the
  header, no cross-request cache).
- [ ] **B3** Tools `my_materials` (summary + filters), `my_wishlist`,
  `my_fleet`, `my_locker`, `my_presets`, `my_history`; names joined
  from the catalog. Listed only with a token.
- [ ] **B4** `what_can_i_craft` and `my_shortfall` — copies of the
  web's coverage and allocation rules, with the web's test cases
  ported.
- [ ] **B5** Bad / revoked token answers in one clear line.
- [ ] **B6** Know-how: signed-in instructions, `ledger` topic.
- [ ] **B7** Per-token rate limit.
- [ ] **B8** README: signed-in setup for each client. Owner deploys.

## C. Web

- [ ] **C1** `lib/api/connections.ts` — list, create, revoke.
- [ ] **C2** Settings → Connections tab: list, new (token shown
  once, copy, per-client paste lines), revoke; the disclosure text.
- [ ] **C3** `/mcp` page section; privacy page statement.
- [ ] **C4** Tests in `web/tests/`.

## D. Close

- [ ] **D1** End-to-end on dev from Claude Code: connect, ask the
  Zeus question, revoke, confirm it is cut off.
- [ ] **D2** Security read-through against 038's checklist.
- [ ] **D3** Changelog entry (with the release that carries it).
