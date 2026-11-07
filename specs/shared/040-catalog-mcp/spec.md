# 040 — Catalog MCP server

*Scope: shared (new top-level `mcp/` package; touches no existing app).
Decided via `docs/mcp-server-feasibility.md` (all clarifications
resolved there 2026-11-04 → 2026-11-07); this spec distills it.*

## What

A public, authless **MCP server** exposing Bosun's Catalog — the
versioned game-data snapshots (materials, items, blueprints/crafting,
mining locations, market price estimates) — as curated tools any MCP
client can call. Two transports from one tool core:

1. **Remote**: Streamable HTTP endpoint on Cloudflare Workers
   (start on `*.workers.dev`; vanity `mcp.sc-bosun.space` is a later
   DNS decision). Users add it as a custom connector — works on
   every Claude plan including Free, plus Claude Code, Cursor,
   ChatGPT dev mode.
2. **Local**: the same tools over stdio, shipped as an npm package
   for local-first users.

## Why

The snapshot DB already answers the questions players ask an LLM
("what does X cost to craft, where do I get the inputs, what does it
dismantle into, what's gold q900 worth?") — but only through Bosun's
own UI. An MCP endpoint makes any AI chat a front-end to it, with
zero install and zero new user data.

## Boundaries (binding)

- **Game data only.** No tool reads or writes user/ledger tables.
  A later authenticated v2 would be its own spec.
- **No auth, read-only** — the anon key over the existing
  least-privilege grants; worst case equals the public website.
- **Patch-correct**: every answer resolves and states the build it
  describes (default channel LIVE).
- **Domain rules carry over**: per-EXACT-quality estimates (thin
  data flagged, never smoothed); q0/q500 outlier surfacing; crafted
  dismantle returns INPUT qualities; Wikelo variants collapse to
  base hulls; dismantle blacklist respected.
- **Supabase insulated by construction**: reads go through a cache
  keyed by (channel, build) — snapshots are immutable, so cached
  data never expires within a build. Direct reads, no export
  pipeline (paid Supabase tier accepted if usage demands).
- **Ubiquitous language**: these tools speak **Catalog**. The name
  "Materials" stays with the holdings context.

## Tool surface (v1)

| Tool | Answers |
|---|---|
| `list_builds` | what channels/builds exist, which is current |
| `find_entity` | fuzzy search over materials / items / vehicles |
| `get_material` | material detail: category, tiers, composition, harvest |
| `get_blueprint` | recipe: ingredients, slots/options/modifiers, crafting meta |
| `crafting_cost` | recursive raw-material rollup for an item |
| `dismantle_returns` | what dismantling yields (blacklist-aware, quality rules) |
| `where_to_find` | deposits, location odds, amenities for a material |
| `price_estimate` | per-exact-quality market estimate with reliability flag |

## Non-goals (v1)

User data tools; write tools; SSE-era clients beyond what the
Workers template serves for free; vanity domain; npm publish
ceremony (package is publish-ready, the actual `npm publish` is an
owner action).

## Acceptance

- Containerized tests green (`docker compose run --rm mcp npm run
  test:run`): tool core against mocked PostgREST responses,
  pagination (1000-row cap), build resolution, domain rules above.
- `wrangler deploy` from the package produces a working endpoint
  (owner-run; deploy itself is not CI'd in v1).
- Stdio entry runs under Node 22 and serves the same tools.
