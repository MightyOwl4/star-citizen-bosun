# SC Bosun Catalog — MCP server

Star Citizen game data (materials, crafting, mining, player-market
estimates) from [SC Bosun](https://sc-bosun.space) as MCP tools, for
any AI chat that speaks MCP. Read-only. Without a connection token it
needs no account and touches no user data — the server reads the same
public game-data snapshots the website shows, via Supabase's public
anon key. With a token a player made in Bosun's Settings it can also
read that player's own ledger, and nothing else (see below).

Spec: `specs/shared/040-catalog-mcp/`. Feasibility background:
`docs/mcp-server-feasibility.md`.

## Tools

`guide` · `list_builds` · `find_entity` · `list_materials` ·
`get_material` · `material_sources` · `get_blueprint` ·
`craft_outcome` · `crafting_cost` · `dismantle_returns` ·
`where_to_find` · `price_estimate` · `ship_ports` ·
`fitting_candidates` · `get_component`

The last three are spec 054 (`src/fitting.ts`): a hull's component
ports, what fits a port with every named stat (and its crafted
values at chosen qualities), one component in full. They return
numbers to compare and never a "best" — the `upgrades` guide topic
tells the model to ask what the ship is for.

## Signed in (spec 055)

Send a Bosun **connection token** (made in the web app under Settings
→ Connections, shown once) and seven more tools appear —
`my_materials` · `my_wishlist` · `my_fleet` · `my_locker` ·
`my_presets` · `my_blueprints` · `my_history` — reading that player's
own ledger. `my_blueprints` answers have / not have only (unlocked by
default, or marked owned in Bosun), and for a blueprint not held the
number of missions that award it, pointing to scmdb.net for which.

- Remote: `Authorization: Bearer bsn_…` request header, e.g.
  `claude mcp add --transport http bosun <url>/mcp --header "Authorization: Bearer bsn_…"`
- stdio: `BOSUN_TOKEN=bsn_…` in the environment.

The token is not a Supabase session. It reaches one database
function, `mcp_read` (migration 00101), which only selects the
grant owner's rows; the Worker passes it in the request body with
the public key, never caches or logs it, and keeps no state. Without
a token, or with any other bearer value, the server is the public
Catalog. A revoked token answers each `my_…` call with one line
saying so.

The know-how ships with the server (`src/knowhow.ts`): the `guide`
tool serves the domain rules by topic (data rules: crafting,
qualities, market, mining, versions; mechanics: upgrades, signatures,
stealth, power, shields, armor, quantum, quantum_travel — v1, community-sourced lines
are marked as such in the text), the initialize instructions
teach the tool chain, and three MCP prompts (`craft-plan`,
`mining-run`, `price-check`) give clients ready-made workflows —
claude.ai surfaces them in the + menu.

Every answer states the game build it describes (default channel
LIVE). Domain rules are baked in: per-exact-quality price estimates
(thin data flagged, never smoothed), q0 shop / q500 dismantle
outliers annotated, Wikelo-style ship variants collapsed to base
hulls, dismantle blacklist warnings.

## Use it (remote — LIVE since 2026-11-07)

- **Claude (any plan incl. Free)**: Settings → Plugins → Connectors →
  Find and add more plugins → Add custom connector →
  `https://bosun-catalog-mcp.sc-bosun.workers.dev/mcp`. Signed in:
  sign-in method "API key", the bare token, sent as
  `Authorization: Bearer` (the dialog as of 2026-12-12).
- **Claude Code**:
  `claude mcp add --transport http bosun-catalog https://bosun-catalog-mcp.sc-bosun.workers.dev/mcp`

## Use it (local stdio — npm publish pending, run from the repo for now)

```sh
BOSUN_SUPABASE_ANON_KEY=<public anon key> npx @bosun/mcp
# or in a Claude Code project:
claude mcp add bosun-catalog -e BOSUN_SUPABASE_ANON_KEY=<key> -- npx @bosun/mcp
```

Env: `BOSUN_SUPABASE_ANON_KEY` (required — Supabase's *public* anon
key; it only unlocks what RLS grants everyone) and
`BOSUN_SUPABASE_URL` (defaults to the hosted Bosun project).

## Development (everything runs in Docker — repo rule)

```sh
docker compose run --rm mcp npm install
docker compose run --rm mcp npm run test:run
docker compose run --rm mcp npm run typecheck
docker compose run --rm mcp npm run build        # dist/stdio.js
docker compose run --rm --service-ports mcp npm run dev   # wrangler dev on 127.0.0.1:8787
```

Tests mock PostgREST at the fetch level (`tests/helpers.ts`); no DB
needed. Architecture: `src/tools.ts` is transport-agnostic over a
`Catalog` (REST + caches); `worker.ts` (Cloudflare, stateless
Streamable HTTP via Hono) and `stdio.ts` are thin entries.

The container sees `mcp/` only, and `mcp/.env` reads as empty inside
it (wrangler would otherwise load it by itself); `wrangler dev` is
published on 127.0.0.1:8787, this machine only (`--service-ports`:
a plain `compose run` publishes nothing).

Limits and failures (`src/guard.ts`, security audit 2026-12-18): every
string argument is capped at 200 characters and every list has a
maximum — the schema says so, the SDK refuses the call before a tool
runs, and `tests/guard.test.ts` fails if a new tool adds an uncapped
one. The Worker refuses a request body over 64 KiB with 413. A read
that fails behind a tool answers with one fixed sentence; what the
database said never reaches the client. The detail is one JSON line
on `console.error` — `wrangler tail` on the Worker (`wrangler.jsonc`
switches on no log storage, so it is seen live or not at all), stderr
on stdio — naming the tool and the failure, never the arguments. A message meant
for the client is thrown as `PublicError`.

Caching: snapshot reads are cached per `(game_version_id,
scmdb_version)` — the scmdb part matters because `sync:crafting`
rewrites crafting tables in place; "latest build" and market
estimates are TTL-cached (5 min / 1 h).

## Deploy (owner runbook)

1. Set the real anon key in `wrangler.jsonc` vars (it is public by
   design) — or `wrangler secret put SUPABASE_ANON_KEY` if preferred.
2. Deploy: `bin/deploy.sh`. It reads `CLOUDFLARE_API_TOKEN` from
   `mcp/.env` on the host and hands it to that one run (the container
   itself sees `.env` as empty); extra arguments go to wrangler. A
   plain `npx wrangler deploy` in the container finds no token and
   falls back to a browser sign-in that cannot finish there.
3. Smoke: `POST https://bosun-catalog-mcp.sc-bosun.workers.dev/mcp` via any MCP client,
   then add it to a claude.ai account as a custom connector.
4. Vanity domain later: move the sc-bosun.space zone to Cloudflare
   DNS (registrar stays name.com) and attach `mcp.sc-bosun.space`
   as a custom domain — or keep workers.dev; see the feasibility doc.

**After every deploy, smoke the live Worker** — the unit tests run on
Node and cannot see Workers-only failures (2026-12-12: a method-bound
`fetch` and a cached pending promise both passed 73 tests and broke
the deployed server). Replay a bad token between public calls; every
line must answer, none with `isError`:

```sh
U=https://bosun-catalog-mcp.sc-bosun.workers.dev/mcp
B="bsn_$(printf '0%.0s' $(seq 1 64))"   # a well-formed token that matches nothing
call() { curl -s -H content-type:application/json -H accept:application/json,text/event-stream \
  ${3:+-H "authorization: Bearer $B"} -X POST $U \
  -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"$1\",\"arguments\":$2}}" | cut -c1-200; echo; }
for i in 1 2 3; do
  call my_materials '{}' t                      # → "connection was revoked or its token is wrong"
  call ship_ports '{"ship":"MOLE"}'             # → the MOLE's ports
  call fitting_candidates '{"type":"Cooler","ship":"MOLE"}'
done
```

Locally the same runs against `npm run dev` (the real Workers
runtime) before deploying.

npm publish of the stdio package is a separate owner decision
(public name TBD; `@bosun/mcp` is the internal name).
