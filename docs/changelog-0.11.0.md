# Bosun 0.11.0 — Ask your AI

*2026-11-07*

## Catalog MCP server

- Bosun's Catalog is now an **MCP server** any AI chat can plug into — claude.ai (every plan, Free included), Claude Code, Cursor, ChatGPT's developer mode. One URL, no account, read-only public game data. The **/mcp** page in the footer has the address and the two-minute setup: `https://bosun-catalog-mcp.sc-bosun.workers.dev/mcp`.
- **Twelve tools** cover the questions worth asking: fuzzy search, blueprints with their slot options and quality curves, recursive crafting cost, predicted craft outcome (a calibrated model — verified against a real Helix II), dismantle returns with blacklist warnings, mining locations with odds and quality ranges, per-exact-quality market estimates, and set-level material queries ("all materials that…" in one call).
- **The know-how ships with the server**: a guide tool carries the domain rules (the q0/q500 traps, why estimates never cross quality brackets, how craft quality really works), and curated field notes fill gaps the wiki data misses — starting with where Sadaryx actually comes from.
- Three ready-made prompts — **craft-plan**, **mining-run**, **price-check** — appear in claude.ai's + menu once connected.
- Every answer states the game build it describes, so a patch-stale fact can't masquerade as current.

## Under the hood

- The server is a stateless Cloudflare Worker over the same per-build data snapshots the site reads; immutable build-keyed caches mean even a popular endpoint barely touches the database. A stdio build of the same tools awaits an npm name.
