# Web app — architecture & conventions

**All code follows these rules from day one.**

Stack: **Vite** · **React 19 + React Router v7** (declarative mode, imports
from `react-router`) · **TypeScript (strict)** · **TanStack Query v5** for
server state · **Supabase** (typed client) · **CSS Modules + SCSS + design
tokens** · **Vitest + React Testing Library**. No Redux — the app is almost
entirely server state.

Everything runs in Docker (see repo-root CLAUDE.md): `docker compose up`
at the repo root for the dev stack (https://bosun.localhost behind the
local nginx-proxy), `docker compose run --rm web npm run test:run` (also
at the root) for tests. Never npm on the host.

## Folder layout

```
src/
  app/         # app shell: providers.tsx, App.tsx (route config)
  pages/       # one module per route/screen
  components/  # shared presentational primitives (X/X.tsx + .module.scss)
  hooks/       # cross-cutting reusable hooks (not data fetching)
  lib/
    supabase/  # typed Supabase client (client.ts)
    api/       # TanStack Query hooks grouped by domain (queries + mutations)
    query.ts   # QueryClient + queryKeys factory
    *.ts       # pure utilities (no React)
  styles/      # tokens.scss, global.scss, _mixins.scss
  types/       # shared domain types + database.types.ts (generated, stub for now)
tests/         # ALL tests + setup.ts, mirroring src/ paths (never inside
               # src/ — colocated tests were search noise)
```

**Where does X go?**

| You're adding… | Put it in |
| --- | --- |
| A screen for a route | `pages/XPage.tsx` |
| Markup reused by 2+ pages | `components/X/X.tsx` (+ `.module.scss`) |
| A test for `src/<path>/x.ts` | `tests/<path>/x.test.ts` |
| A Supabase read/write | `lib/api/<domain>.ts` as a `useQuery`/`useMutation` hook |
| Generic reusable logic | `hooks/useX.ts` |
| A pure helper (no React) | `lib/x.ts` |
| Colours/spacing/fonts | a token in `styles/tokens.scss` |
| A shared domain type | `types/` (or colocated next to its module) |

Imports use the `@/` alias (`@/lib/query`, not `../../..` chains); relative
imports within the same folder are fine.

## Data layer — TanStack Query

**No component or page calls `supabase` directly.** All access goes through
a hook in `lib/api/<domain>.ts`.

- Reads are `useQuery`, keyed via the `queryKeys` factory in `lib/query.ts`
  (never hand-write a key array).
- Writes are `useMutation` that on success `invalidateQueries` for the
  affected key or update the cache optimistically.
- Loading/error state comes from the hook (`isPending`, `isError`) — no
  ad-hoc `useState` flags or silent `console.error`.
- **Bulk reads page through `fetchAllPages`** (`lib/api/paging.ts`) with a
  deterministic `.order(...)` (unique column or PK). Hosted Supabase caps
  every PostgREST response at its max-rows setting (1000 by default), so a
  lone `.range(0, 9999)` silently truncates the catalog.

## Styling — CSS Modules + SCSS + tokens

- No inline `style={{}}`. Styles live in a colocated `X.module.scss`.
- No raw hex/px for themeable values — use variables from
  `styles/tokens.scss` (`var(--text-primary)`, `var(--space-3)`).
- **Per-page accent:** the page wrapper sets `--accent` from a named token
  (`--accent-ledger`, `--accent-pipeline`, `--accent-wishlist`);
  components only ever read `var(--accent)`.
- SCSS mixins come in via relative `@use '../../styles/mixins'` — the `@/`
  alias does not work inside SCSS.

## Testing — Vitest + RTL

- Tests live in `tests/`, mirroring `src/` paths, and import via the `@/`
  alias. Globals are on (`describe`/`it`/`expect`/`vi` need no import);
  setup is `tests/setup.ts`; config lives in the `test` block of
  `vite.config.ts`.
- Test: pure utils and hooks (unit), shared components (render/interaction),
  a smoke render per page. Data hooks: mock `@/lib/supabase/client` and
  wrap in a `QueryClientProvider`.

## Supabase

- `types/database.types.ts` is a permissive stub until the Supabase project
  and ledger schema exist; then generate real types with
  `supabase gen types typescript` and type the client end-to-end.
- Row-level security is the auth boundary — the desktop app syncs through
  the same API with per-user credentials.
- Discipline rule: **use it as a plain relational store.** No JSONB
  columns, no Postgres-specific cleverness in the schema — keep it
  portable.

## Deployment (decided direction)

Static build (`npm run build` → `dist/`) hosted on Vercel or
CloudFront; Supabase is the only backend. No servers of ours.
