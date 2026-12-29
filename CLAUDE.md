# Bosun — Star Citizen player companion (monorepo)

Project name: **Bosun** (public-facing "SC Bosun"; chosen 2026-07-18) —
the ship's officer for equipment, stores, and rigging. Packages:
`@bosun/web`, Python package `bosun`.

Two apps that work standalone or in tandem, tracking ore through
mining → refinery → storage → transfer:

- `desktop/` — Windows-only Python 3.12 + PyQt6 companion app:
  hotkey-triggered screen capture + OCR of in-game screens, local SQLite
  ledger, overlay/confirm UI. uv-managed; see `desktop/README.md`.
  Commands (all containerized): `make sync` / `make test` / `make lint`
  in `desktop/`; `make dev` (GUI) is a host-run exception needing an OK.
- `web/` — Vite + React 19 + TypeScript strict + TanStack Query + Supabase
  (used as a plain relational store; static hosting on Vercel/CloudFront):
  ledger views, planning, wishlist; must be useful without the desktop app
  running. Conventions contract: `web/FRONTEND_ARCHITECTURE.md`.
  Dev server: `docker compose up` at the REPO ROOT (the consolidated
  stack: nginx-proxy with a self-signed cert fronts everything —
  web at https://bosun.localhost, admin at
  https://admin.bosun.localhost, the documentation at
  https://docs.bosun.localhost; `certs/generate.sh` once per clone);
  tests: `docker compose run --rm web npm run test:run` at the root.
- `shared/` — contracts both apps depend on: ledger schema, closed
  vocabularies (ores, refineries, methods), sync/API contract.
- `supabase/` — SQL migrations, the cross-app data contract (versioned
  game-data snapshots, later user data). Applied by tools and tests.
- `tools/data-sync/` — TypeScript pipeline pulling SC Wiki API game data
  into the DB as immutable per-(channel,build) snapshots. Commands (in
  that dir): `docker compose run --rm tools npm run test:run` / `... npm
  run sync -- --channel LIVE [--no-enrich] [--apply-migrations]`.
  Crafting is SCMDB's (073): every blueprint, its slots and curves and
  the reward pools that say where it comes from, read from Krovax's
  public mirror (github.com/KrovaxCode/SCMDB_DATA; scmdb.net itself
  challenges datacenter IPs). `npm run sync:crafting` writes it into
  the newest snapshot in place, and can move crafting a patch ahead of
  the snapshot's own build. One `CraftingSource` per source under
  `src/sources/`; the wiki is the emergency fallback
  (`CRAFTING_SOURCES=wiki`), and `craftingFilter.ts` lists blueprints
  left out of Crafting altogether.
- `mcp/` — public MCP server exposing the Catalog (game data only,
  read-only, anon-key REST): one transport-agnostic tool core, two
  entries — Cloudflare Worker (stateless Streamable HTTP at /mcp)
  and stdio npm package. Spec 040; commands (in that dir):
  `docker compose run --rm mcp npm run test:run` / `... npm run
  typecheck`. Deploy is owner-run (`wrangler deploy`), README has
  the runbook.
- `extension/` — the **Bosun extension** (spec 074): an optional
  Manifest V3 browser extension, sideloaded, that hands a ship's
  loadout from the web app's ship page to another site in the
  player's own browser. Always on for Bosun's site (it only says it
  is installed); every other site is an **integration** with its own
  switch, off by default — first one: Load in SPViewer. It makes no
  network request (a test reads the built files). Shares no code with
  `web/`: the hand-over shape lives in `extension/src/protocol.ts`
  and is copied in `web/src/lib/handover.ts` / `extension.ts`.
  Commands (in that dir): `docker compose run --rm extension npm run
  test:run` / `... npm run typecheck` / `... npm run build[:dev]`.
  Released as a zip attached to every web release (`RELEASING.md`).
- `admin/` — LOCAL-ONLY ops/moderation console (Vite + React ui, tiny
  Express+pg api in one container): user search/stats, share-link
  listings, the moderation-runbook actions as buttons. No auth by
  design — it runs with the owner's connection strings (admin/.env)
  and is never deployed. Part of the root compose stack:
  https://admin.bosun.localhost (proxy binds 127.0.0.1 only).
- `docs-site/` — the players' documentation (docs.sc-bosun.space;
  Astro Starlight, Markdown under `src/content/docs/`): **guides**, one
  per job a player does, kept lean, and **reference** pages, one per
  screen, option and switch, which the guides and the app's help
  buttons link to. Part of the root compose stack:
  https://docs.bosun.localhost. A screen or option that changes takes
  its reference page with it. Not to be confused with `docs/`.
- `docs/` — research and feasibility notes, runbooks, security audits;
  `docs/design-mocks/` holds the brand/design artifacts (palette.html —
  the four official themes, logo-prototypes.html).

Read `ARCHITECTURE.md` for the bird's-eye view and hard constraints,
`RESEARCH.md` for the feasibility research behind every major decision.

Releases (web and desktop) follow `RELEASING.md` — owner-requested,
one request per release, never on Claude's own initiative.

## The commitment — `COMMITMENT.md` is the law

`COMMITMENT.md` at the repo root is Bosun's promise to the players
who use it (the game is never touched, nothing is for sale, data stays the
player's, consent per kind, everything in the open). It ranks above
every other file here, this one included.

- Every `spec.md` carries a short **Commitment** section: which
  promises the feature touches and how it keeps them ("none" is a
  valid answer, stated).
- A feature that would break a promise is not built. Stop and say so;
  changing a promise is the owner's act, under the file's own rule
  (30 days' notice, never reaching back).
- When code and the commitment disagree, the code is the bug.
- The Privacy page, the Terms and the docs repeat it and never
  contradict it; a change to what Bosun reads, keeps or sends is
  named in that release's notes.

## How we develop (spec-driven, loose)

We follow the speckit *pattern* — specify → clarify → plan → tasks →
implement — but **not** its tooling. Guide the process manually:

- Each feature gets a folder `specs/<scope>/NNN-short-name/` where scope is
  `shared` (spans both apps), `web`, or `desktop`. `NNN` is globally
  sequential across all three scopes (001, 002, … — never reused).
- Inside, in lifecycle order: `spec.md` (what & why, no tech), then
  `plan.md` (how, per-app breakdown for shared features), then `tasks.md`
  (dependency-ordered), then implementation in the app dirs.
- Clarifying questions get asked before planning; answers are folded back
  into `spec.md`, not kept as a separate transcript.
- **DDD by spirit** (naming & structuring, no ceremony): the ubiquitous
  language wins — once a user-facing term is adopted it is used
  everywhere (routes, components, files, query keys, specs). E.g. the
  holdings context is **Materials** (was "inventory"), the game-data
  browser is **Catalog**, a **Lens** is a named outbound filter over
  one's own stock (021 — never use "lens" loosely for views).
  022 claims: an **Organisation** is a virtual shared inventory (a
  member's attached lens leaks stock in as **contributions** —
  advisory, never custody); a **contributor** has a lens attached, a
  **viewer** doesn't (state, not role); a **pledge** is a consented
  exact-quantity promise against an org wishlist need (pledged →
  handed over → confirmed by the **wishlist lead**); a **draft org**
  has fewer than two contributors and its share links stay dark.
  Renames follow the language, not vice versa.
- **Do not run `.specify/scripts/`** and do not invoke the `/speckit-*`
  skills unless the user explicitly asks. The templates in
  `.specify/templates/` are fine as starting points for spec/plan/tasks
  files — copy the shape, skip the script-driven ceremony.
- **No forced branching.** Never auto-create feature branches. Work on the
  current branch; the user decides if/when to branch. Commit only when
  asked.

## Command execution rules

- **Host commands go through git-bash** (the Bash tool, POSIX syntax) for
  anything git/grep/sed-like — looking up or manipulating source code.
  Use PowerShell only when something is genuinely Windows-specific.
- **Never invoke project third-party dependencies directly on the host**
  (no host `pip install`, `npm install`, or running the project's
  libraries/tools on host). Supply-chain-attack containment: all
  dependency installation and execution happens in Docker —
  - `web/` gets a docker-compose setup (created with the project);
  - Python work runs in a base `python` image with the repo mounted.
  Host-native tools that are fine: git, editors, docker itself, and
  stock OS utilities. If a task seems to require breaking this rule
  (e.g. live screen-capture testing needs host access), stop and ask.

## Hard constraints (from RESEARCH.md — EULA/anti-cheat posture)

Never, in any code in this repo: read game memory, inject/hook into the
game process, modify game files, or automate game input. Capture is
passive and external (hotkey-triggered screenshots), display is a separate
topmost window or second screen. OCR runs on CPU in short bursts at low
process priority.

## Environment notes

- Windows 11 host. Per the execution rules above, Python + Tesseract +
  all pip packages live in Docker, not on the host (the host `py` 3.14
  exists but is not for project work).
- The desktop capture agent is Windows-only by design; ledger/web layers
  stay portable.

## Keyboard stage hints (monsgeek-claude-pulse)

When a spec, plan, or task stage concludes and needs my review before
work can continue (spec drafted, clarifying questions posed, plan or
tasks ready for sign-off, a task finished and awaiting acceptance),
record it with the pulse-stage skill. Clear it when I have responded
and work moves on.
