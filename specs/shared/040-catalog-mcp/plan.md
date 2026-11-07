# 040 — Catalog MCP server — plan

## Package layout (new top-level `mcp/`)

```
mcp/
  package.json          # @bosun/mcp — deps: @modelcontextprotocol/sdk, agents, zod
  tsconfig.json
  vitest.config.ts
  docker-compose.yml    # node container, volume-mounted; tests + wrangler run here
  wrangler.jsonc        # Workers config: DO binding (McpAgent), nodejs_compat
  src/
    env.ts              # SUPABASE_URL / SUPABASE_ANON_KEY resolution (worker vars / process.env)
    rest.ts             # PostgREST client over fetch: select builder, fetchAllPages (1000 cap, ordered)
    cache.ts            # build-keyed immutable cache + short-TTL "latest build" entry
    catalog.ts          # typed readers: builds, materials, items, blueprints, deposits, estimates
    domain.ts           # domain rules: wikelo collapse, quality outliers, thin-data flagging, blacklist
    tools.ts            # registerTools(server, deps) — the 8 tools, transport-agnostic
    worker.ts           # Cloudflare entry: McpAgent subclass + serve("/mcp") / serveSSE("/sse")
    stdio.ts            # npm-bin entry: StdioServerTransport
  tests/
    rest.test.ts  cache.test.ts  tools/*.test.ts   # mocked fetch, fixture JSON
  README.md             # connector setup (Claude/claude.ai, Claude Code), deploy, npx usage
```

## Key decisions

- **One tool core, two entries.** `tools.ts` takes a `McpServer` and
  a `CatalogDeps` object (rest + cache + now()); `worker.ts` and
  `stdio.ts` only differ in transport and env plumbing. This is what
  makes the npm package a byproduct, as decided.
- **Workers path = stateless Streamable HTTP via Hono + `@hono/mcp`**
  (revised from the agents-SDK/Durable-Object template during
  implementation): no DO binding at all, a fresh `McpServer` per
  request over a shared per-isolate catalog cache. Simpler free-tier
  story; our tools need no sessions or server-push.
- **REST, not pg.** All reads via PostgREST with the anon key —
  identical to what the browser does, so grants are already proven.
  Every list read is ordered + paged (`fetchAllPages`, repo rule).
- **Caching**: in-memory `Map` keyed
  `${buildId}:${scmdb_version}:${query}` — `sync:crafting` replaces
  the crafting tables *in place* on the latest build, so
  `crafting_meta.scmdb_version` must be part of the key (recon
  finding) — plus a ~5 min TTL entry for "latest build per channel"
  and a short-TTL cache for the daily-replaced market estimates. Worker isolates lose memory on eviction — acceptable;
  Cache API/KV is a later optimization, not v1.
- **Env**: `SUPABASE_URL`, `SUPABASE_ANON_KEY`. Worker: wrangler
  `vars` (anon key is public by design — it ships in the web bundle).
  Stdio: process.env with documented defaults; `.dev.vars`
  git-ignored for local wrangler dev.
- **Container-only execution** (repo law): `mcp/docker-compose.yml`
  mirrors tools/data-sync; `npm install`, vitest and wrangler all run
  in the container. Deploy (`wrangler login`/`deploy`) is owner-run
  from the same container.
- **Testing**: vitest; PostgREST mocked at `fetch` level with fixture
  JSON per table; no live DB in tests. Domain rules each get explicit
  cases (wikelo collapse, q0/q500 surfacing, thin-estimate flag,
  blacklist, recursion depth cap in crafting_cost).

## Risks owned

- 10 ms CPU (Workers free): tools are JSON joins over cached arrays;
  `crafting_cost` gets a depth cap + memoization.
- agents-SDK API drift: pinned versions; worker entry kept thin so a
  transport swap (e.g. to raw streamable handler) touches one file.
- anon grants: verified against 00002/00061/00078 during build; any
  game-data table found anon-unreadable gets a migration PR flag, not
  a workaround.
