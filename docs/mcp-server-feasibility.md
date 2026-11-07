# Public MCP server for Bosun game data — feasibility & cost

*Drafted 2026-11-05. Status: research, nothing scheduled. Decided so
far (user, 2026-11-04): the target shape is a **hosted remote MCP
endpoint** anyone can add to their AI client, **game data only** —
no personal ledger, no auth, read-only. If this graduates it becomes
a spec (new scope question: it's neither `web` nor `desktop`; likely
a new top-level `mcp/` package, spec under `specs/shared/`).*

## Premise

The snapshot DB already holds exactly what an LLM needs to answer
Star Citizen materials/crafting questions: `materials` +
`material_quality_tiers`, `items` + `item_stats`, `blueprints` +
`blueprint_ingredients` + `blueprint_dismantle_returns` + the
slot/option/modifier tables, `locations` / `deposits` /
`material_location_odds`, `vehicles`, and the 024 market layer
(`market_price_estimates`, daily stats). All of it immutable
per-(channel, build), all readable through the Supabase Data API
with the public anon key under the 00061 grant-hygiene scheme.

A remote MCP server is a thin curation layer over that: a handful of
purpose-built tools (not raw SQL) at one HTTPS endpoint speaking
MCP's Streamable HTTP transport. Users paste the URL into their
client as a custom connector; "what does a Greycat Salvage Backpack
cost to craft on LIVE and where do I mine the inputs?" becomes
answerable inside any MCP client, sourced from Bosun's snapshots.

## Client reach (why remote beats stdio for strangers)

- **Claude**: custom connectors (remote MCP) work on **every
  individual plan including Free** (Free is capped at one
  connector), across claude.ai, Claude Desktop, Cowork and mobile.
  Local stdio servers do *not* reach claude.ai or mobile.
- Claude Code, Cursor, VS Code/Copilot, ChatGPT (developer mode)
  all take remote MCP URLs.
- Zero install for the user — the whole pitch. A stdio npm
  package ships alongside (decided 2026-11-07): same tool core,
  second transport, for Claude Code / local-first users.

## Tool surface (v1 sketch, game data only)

Every tool resolves "latest build on channel" first (default LIVE)
and stamps the build into its answer, so responses are
patch-correct and say so.

- `find_entity(name)` — fuzzy search across materials/items/vehicles
  (Wikelo variants collapse to base hulls, per standing rule).
- `get_blueprint(item)` — recipe with ingredients, slots/options/
  modifiers, crafting location constraints.
- `crafting_cost(item, depth?)` — recursive raw-material rollup.
- `dismantle_returns(item)` — incl. the blacklist; crafted items
  return INPUT qualities, shop/loot q0/q500 quirks surfaced, never
  smoothed (exact-quality rule holds here too).
- `where_to_find(material)` — deposits, location odds, amenities.
- `price_estimate(material, quality)` — per EXACT quality, thin
  data flagged the same way the ⚠-glyph Trade view does.
- `quality_tiers(material)`, `list_builds(channel)` as utilities.

Guardrails baked into tool output text: estimates-not-promises
wording, build stamp, the no-pooling rule. ~6–8 tools total.

## Hosting options

### A. Cloudflare Workers — recommended

The de-facto home for authless remote MCP servers. Cloudflare's
agents SDK handles the Streamable HTTP transport entirely
(`McpAgent` + the official `remote-mcp-authless` template); tool
code is plain TypeScript.

- **Cost: $0.** Free tier = 100k requests/day (Durable Objects,
  SQLite-backed, are also on the free plan if we use the stateful
  path; a stateless streamable-HTTP server may not even need one).
  Paid plan is $5/mo if ever outgrown — 100k req/day is orders of
  magnitude above plausible traffic for a niche SC tool.
- **Fits the posture.** Serverless, no box to patch — the
  static-hosting stance survives; this is config, not ops.
- **Free-tier caveat:** 10 ms CPU per request. Fine for
  JSON-passthrough tools; the one compute-ish tool
  (`crafting_cost` recursion) runs over cached JSON and stays well
  under.
- **Caching is the killer feature here:** snapshots are immutable
  per (channel, build), so every Supabase read is cacheable
  essentially forever keyed by build id (Worker Cache API / KV,
  both free tier). Supabase sees traffic only on cache miss after
  a new build lands → egress stays ~zero regardless of MCP
  popularity.
- **DNS (resolved 2026-11-07):** the zone lives at **name.com**,
  fully manageable, and it is small — apex A → Vercel
  (216.198.79.1), `_vercel` verify, SPF `-all` / DMARC reject /
  null-DKIM antispam set, one Google verification TXT. A Workers
  *custom domain* needs the zone **on Cloudflare DNS** (free plan
  = nameserver delegation; CNAME-only setup is Business-tier), so
  the choices are:
  1. **Spike on `*.workers.dev`** — zero DNS changes, decide
     vanity later. Recommended starting point.
  2. **Move nameservers to Cloudflare** (registrar stays
     name.com): Cloudflare imports the records on zone add; with
     this few records it's a ~30-minute, low-risk migration and
     unlocks `mcp.sc-bosun.space` + Cloudflare's cache/WAF in
     front. Do it only when the server has proven itself.
  3. **Host on Vercel instead** (option B below): vanity domain is
     then just a CNAME at name.com, no migration — the strongest
     argument for plan B if the vanity URL matters early.

### B. Vercel function (mcp-handler)

Rides the account that already deploys the web app; Vercel ships an
official MCP adapter for exactly this. Zero new vendors. Costs
nothing incremental on the existing plan at this traffic level.
Slightly weaker story on response caching and on per-endpoint rate
limiting than Cloudflare; also couples an always-on public API to
the same project/account that serves the site. Solid plan B.

### C. AWS Lambda

The AWS account exists (S3 backups, OIDC already wired). Free tier
1M req/mo. But the MCP adapter story is less turnkey, and it needs
API Gateway/function-URL + IAM wiring — more pieces for the same
result. Only attractive if consolidating on AWS matters someday.

### D. Container on a VPS — rejected

First always-on box Bosun would operate: patching, uptime, abuse
handling. Everything the project has avoided. No.

## Abuse surface & safety

- **No auth, by design** — the data is public game data; the anon
  key is already public in the web bundle; 00061/00078 grants mean
  the worst a hostile caller can do is read what the website
  already serves. No user tables are reachable from this server at
  all (it simply has no tools that touch them).
- Rate limiting: Cloudflare WAF rate rules (free tier includes
  one rule — enough: N req/min per IP on the endpoint).
- The build-keyed cache means a hammering client hits Cloudflare,
  not Supabase — the DB is insulated by construction.
- Prompt-injection posture: the server only *serves* data; tool
  descriptions are ours; no tool takes free-form SQL or URLs.

## Cost summary

| Item | Expected | Ceiling |
|---|---|---|
| Cloudflare Workers | $0 (free tier) | $5/mo paid plan |
| Supabase egress | ~$0 (cache-insulated) | Pro $25/mo — accepted if usage ever demands it (user, 2026-11-07) |
| Domain/DNS | $0 (`workers.dev`) | zone move if vanity URL |
| Ops | none (serverless) | — |

Build effort, not calendar promise: scaffold from the authless
template + 6–8 tools + the build-resolution/caching layer + tests
(reusing data-sync fixtures/types) ≈ a few focused days. The paged
read rule (1000-row REST cap → fetchAllPages, deterministic order)
applies to the snapshot reads that warm the cache.

## Open questions before this becomes a spec

1. ~~Where does the sc-bosun.space DNS zone live?~~ **Resolved:
   name.com, fully manageable** — see the DNS point above; start
   on workers.dev, vanity is a later nameserver move (or free via
   CNAME if hosting lands on Vercel instead).
2. ~~Direct Supabase or nightly static bundle?~~ **Resolved
   (user, 2026-11-07): direct-with-cache.** A paid Supabase plan
   is both the most likely need if usage ever grows and an
   acceptable cost when it does — no export pipeline.
3. ~~Stdio npm package alongside?~~ **Resolved (user,
   2026-11-07): yes.** The tool core is written
   transport-agnostic; the package ships the same tools over
   stdio for Claude Code / local-first users.
4. Naming in the ubiquitous language: the tools speak **Catalog**
   (game data). Keep "Materials" strictly for the holdings context
   it already owns — a later authenticated v2 would claim it.

## Verdict

Feasible at effectively **$0/month** with no standing ops, without
bending the static-hosting posture: Cloudflare Workers, authless
Streamable HTTP, game-data-only tools over build-keyed immutable
caches. The main pre-spec homework is the DNS-zone question and a
one-evening spike deploying the authless template with a single
`find_entity` tool against dev Supabase.
