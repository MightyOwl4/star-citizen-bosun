# 040 — Catalog MCP server — tasks

Dependency-ordered. [ ] open, [x] done.

- [x] T1 Scaffold `mcp/` package: package.json, tsconfig,
      vitest.config, docker-compose.yml, README stub. Container
      `npm install` runs clean.
- [x] T2 `rest.ts`: PostgREST fetch client (select/filters/order),
      `fetchAllPages` honoring the 1000-row cap with deterministic
      order. Unit tests with mocked fetch.
- [x] T3 `cache.ts`: immutable build-keyed cache + TTL'd latest-build
      entry. Unit tests (hit/miss/TTL).
- [x] T4 `catalog.ts`: typed readers — latest build per channel,
      materials (+tiers, composition, harvest), items (+stats),
      blueprints (+ingredients, slots/options/modifiers, meta,
      dismantle returns, blacklist, flags), deposits/odds/amenities,
      vehicles, price estimates (+sample counts).
- [x] T5 `domain.ts`: wikelo base-hull collapse, q0/q500 outlier
      annotations, crafted-returns-INPUT-qualities note, thin-data
      reliability flag (mirror web thresholds), dismantle blacklist
      filter. Tests per rule.
- [x] T6 `tools.ts`: the 8 tools over T4/T5, zod input schemas,
      build-stamped responses. Tests per tool (fixture-driven).
- [x] T7 `stdio.ts` entry + bin wiring; manual smoke via container
      (`echo initialize | node dist/stdio.js` class check).
- [x] T8 `worker.ts` + wrangler.jsonc (stateless Hono Streamable
      HTTP — no DO binding; see plan revision). `wrangler deploy
      --dry-run` passes in container.
- [x] T9 README: claude.ai connector setup, Claude Code
      `claude mcp add`, npx usage, deploy runbook.
- [x] T10a First deploy DONE 2026-11-07:
      https://bosun-catalog-mcp.sc-bosun.workers.dev (token in
      git-ignored mcp/.env, scoped + IP-pinned); real anon key in
      wrangler vars; live HTTP smoke green incl. stateless
      tools/call.
- [ ] T10b Remaining owner actions: add as claude.ai custom
      connector + smoke from a Free-plan account; decide public
      npm name and publish the stdio package.
