# Architecture — bird's-eye view

*Companion to RESEARCH.md (feasibility, 2026-07-13). This file is the map;
specs under `specs/` are the territory. Update this file whenever a
feature changes a boundary drawn here.*

## What we're building

A two-part system that tracks a player's ore through the full pipeline —
**mined → refining → stored → in transit → sold/crafted** — across
locations in Star Citizen, fed by passive OCR of game screens plus manual
entry, enriched by external APIs (UEX prices/refinery data, SC Wiki
blueprints).

```
┌────────────────────────── Windows gaming PC ─────────────────────────┐
│  Star Citizen (Borderless)                                           │
│        │ hotkey-triggered capture (never inject/hook/read memory)    │
│        ▼                                                             │
│  DESKTOP APP (Python)                                                │
│  capture → screen-type detect → OCR → vocab fuzzy-match →            │
│  confirm/correct dialog → local SQLite ledger → overlay display      │
└──────────────┬───────────────────────────────────────────────────────┘
               │ sync (contract in shared/, mechanism TBD)
               ▼
        WEB APP (Vite/React + Supabase)
        ledger views · pipeline dashboard · crafting wishlist ·
        refine/sell planning (UEX prices) · manual entry
               │
               ▼
        External APIs: UEX Corp v2.0 (prices, refinery data,
        user_refineries_jobs_add push) · SC Wiki /api/blueprints
```

## Game-data plane (feature 001, built 2026-07-18)

`tools/data-sync` pulls the SC Wiki API (blueprints, commodities, items)
and writes **immutable versioned snapshots** into the DB: every record
is keyed by (game_version_id, uuid); LIVE/PTU builds coexist; a change
report is the diff between consecutive builds of a channel. The web app
reads version-scoped via a global version selector. Schema lives in
`supabase/migrations/` — the cross-app contract. Quality model from
source data: materials carry `tier`, items carry `rarity`, blueprint
outputs carry `grade`.

## The parts and what each owns

### `desktop/` — capture companion (Python, Windows 10/11 only)

Owns: screen capture (mss / Windows.Graphics.Capture), screen-type
detection (anchor templates, versioned per game patch), OCR (Tesseract
digits + PP-OCRv4 text, rapidfuzz against closed vocabularies), the
confirm/correct dialog (first-class, not an afterthought), the **local
SQLite ledger** (source of truth in standalone mode), optional topmost
overlay (PyQt6).

Standalone mode: fully functional with no web app and no network — capture,
ledger, overlay all local.

### `web/` — planning & viewing app (Vite + React 19 + TS + Supabase)

Owns: ledger browsing/dashboard across locations, crafting wishlist
(blueprint ingredients diffed against ledger), refine/sell recommendations
from UEX price data, manual entry/editing for players not running the
desktop app.

Stack: Vite · React 19 + Router · TypeScript strict · TanStack Query ·
Supabase (managed Postgres used strictly relationally — no JSONB, schema
stays portable) · CSS Modules + SCSS tokens · Vitest + RTL. Deploys as a
static build on **Vercel at https://sc-bosun.space** (decided 2026-07-19;
`web/vercel.json` carries the SPA rewrite + headers); Supabase is the only
backend, and its REST API + row-level security doubles as the desktop
app's sync target.
Conventions: `web/FRONTEND_ARCHITECTURE.md`.

Standalone mode: fully functional with manual entry only — no desktop app
required.

## Environments & release flow (set 2026-07-19, launch day)

Branch ladder: **`dev`** (unstable, daily work) → **`main`** (stable,
CI-green; every push makes a Vercel *preview* = staging, deliberately
against the production DB — prerelease validation on real data) →
**`release`** (production at https://sc-bosun.space; moved only by
pushing a `web-<version>` tag, which `.github/workflows/release-web.yml`
fast-forwards — Vercel's Git integration ignores tags). Desktop releases
keep their separate plain-version tags.

Databases: **prime** (hosted Supabase, production + main-preview staging)
and **bosun-dev** (second hosted project, same migration chain) for
local development. The seam is Vite's env layering: git-ignored
`web/.env.development` holds the dev project's keys, so `docker compose
up` (the dev server) talks to the sandbox while builds keep prime.
Migrations rehearse on the local compose Postgres, then apply to
bosun-dev and prime via the runner with the respective git-ignored
`.env.dev` / `.env.hosted` DATABASE_URLs. OAuth providers carry both
projects' callback URLs.

### `extension/` — the Bosun extension (TypeScript, Manifest V3; optional)

A website cannot put anything into another website; a browser
extension can, in the player's own browser. The extension is always on
for Bosun's own site, where it writes a mark on the page (installed,
version, which integrations are on) and takes a **hand-over** the page
posts to its own window. Every other site is an **integration** with
its own switch, off by default, whose site is asked of the browser
only when the player turns it on. First integration: Load in SPViewer
(spec 074) — it reads the open ship's port numbering from SPViewer's
page, writes one saved loadout into SPViewer's own browser storage and
presses Load on it. No network request anywhere in it; no code shared
with `web/` (the hand-over shape is copied on both sides and
versioned by a protocol number). Sideloaded; the zip rides on every
web release.

### `shared/` — contracts (no app code)

Owns: **ledger schema** (item, qty, location, container, pipeline state,
timestamps), **closed vocabularies** (ores, refineries, refining methods —
also the OCR fuzzy-match dictionaries), **sync/API contract** between the
apps, external API client conventions. Anything both apps must agree on
lives here and changes only via a `specs/shared/` feature.

## Tandem operation (decided direction, details per spec)

- The desktop app is the *producer* (OCR events → ledger entries); the web
  app is the *consumer/editor*. When paired, they reconcile over the sync
  contract in `shared/`.
- Conflict rule of thumb: the ledger is append-friendly (events +
  corrections), so sync is event-shipping rather than row-overwriting —
  to be pinned down in the sync feature spec.
- Sync mechanism (localhost API? hosted service? file drop?) is **open** —
  decide in its own `specs/shared/` feature, not ad hoc.

## Hard constraints (non-negotiable, from EULA/anti-cheat research)

1. No game-memory reading. No DLL injection or hooks. No game-file
   modification. No input automation.
2. Capture is externally triggered by explicit user action (hotkey), not
   continuous.
3. OCR: CPU-only, short bursts, capped threads, at the priority the
   player sets (low, normal or high; normal unless changed),
   model weights in system RAM (GPU/VRAM are the game's).
4. Overlay is a separate topmost window; game runs Borderless/Windowed.

## Decided vs. open

Decided (see RESEARCH.md §"Decisions made" for rationale):
- Desktop stack: Python 3.12+ · mss · OpenCV (headless) · pytesseract +
  rapidocr · rapidfuzz · PyQt6 · sqlite3 · httpx · pynput. uv + Makefile +
  PyInstaller pipeline (starfield-tool precedent). Electron (+ optional
  Python sidecar, gts-dashboard-style) was evaluated 2026-07-17 and
  declined: single runtime, best CV ecosystem, smallest RAM footprint
  beside a running game.
- Scan on hotkey, not continuous. Manual confirm/correct before commit to
  ledger.
- Anchor-template packs versioned per game patch, updatable independently
  of app releases (UI churn is the main ongoing cost).
- Fixtures-first: raw screenshots per patch in `fixtures/<patch>/` so all
  parser work is testable offline.

- Web stack: Vite + React 19 + TS strict + TanStack Query + Supabase;
  static hosting (Vercel/CloudFront). Dev fully in Docker.

Open (each becomes a spec when its time comes):
- Sync details: desktop → Supabase via its REST API is the decided
  direction; pairing/auth (per-user credentials in the desktop app),
  offline queueing, and conflict handling need their own spec.
- UEX push (per-user API key handling) — optional, off by default.
- Whether/what to adopt from Regolith's open-source OCR and work-order
  model (RESEARCH.md open question #1).

## Roadmap shape (from research MVP ordering)

1. Refinery-order capture (desktop) — hotkey → parse → confirm → ledger.
2. Local inventory scan (desktop) — ore rows + quantities per location.
3. Pipeline states + unified cross-location view (shared: schema; both apps).
4. Later: mining-bag HUD capture, UEX price-aware planning, template-pack
   auto-update, crafting wishlist (web, pure API work — no OCR).
