# 028 — Error reporting: plan

## Pieces

### `web/src/lib/report.ts` — the one door
Everything in the app reports through this module; Sentry is an
implementation detail behind it, so tests mock one file and the SDK
never leaks into components.

```ts
initReporting(): void                       // main.tsx, before render
reportError(err: unknown, ctx?: Ctx): void  // exceptions
reportInvariant(name: string, ctx: Ctx): void // breaches, deduped per session by `${name}:${ctx.key}`
setRoute(path: string): void                // tag, no query string
```
`Ctx = { key?: string } & Record<string, string | number | null>`.
When `import.meta.env.VITE_SENTRY_DSN` is empty every function is a
no-op (a `console.warn` in dev for invariants, so they stay visible).

### SDK wiring
- `@sentry/react` (pinned; installed in the container). `Sentry.init`
  with `dsn`, `release: 'web-' + __APP_VERSION__`, `environment` from
  `import.meta.env.MODE`, `sendDefaultPii: false`, no replay/tracing
  integrations, `beforeSend` scrubbing: every `request.url` and
  breadcrumb URL loses its query string; Supabase REST URLs keep only
  the table path.
- `beforeBreadcrumb`: drop `ui.input`/`ui.click` breadcrumbs entirely.

### Catching
- `Sentry.ErrorBoundary` → own `ErrorPanel` (plain text, reload
  button, event id) mounted in `Providers` around `<App />`.
- `lib/query.ts`: `QueryCache({ onError })` and `MutationCache({ onError })`
  call `reportError(err, { key: JSON.stringify(queryKey) / mutationKey })`.
  Auth-expiry errors (401/`JWT expired`) are skipped — they are a
  session state, not a bug.
- `setRoute` from a tiny hook in `Layout` on location change.

### Invariants (pure checks, called where the data is assembled)
- `lib/invariants.ts`: small predicates returning `{ name, ctx } | null`
  so tests cover them without Sentry:
  - `craftedWithoutMix(holding, blueprintSlots, slotRows)`
  - `loadoutLinkBroken(loadoutRow, holdingsById, shipId)`
  - `holdingLocationUnknown(holding, locationNames)`
  - `shareWithoutVersion(payload)`
  - `unparsableBuild(recorded_build)`
- Call sites: `ShipPage`/`SharedShipPage` (mix, loadout link,
  share version), `StashPage` locations dialog (unknown location),
  `lib/stash.ts` grouping (build parse). Each call site is one line:
  `for (const b of checks) if (b) reportInvariant(b.name, b.ctx)`.
  Behaviour is unchanged on breach.

### Source maps (optional, T07)
`@sentry/vite-plugin` with `SENTRY_AUTH_TOKEN` in the Vercel build;
plugin is a no-op without the token. Maps are uploaded, not served.

### Privacy + settings copy
`PrivacyPage`: rewrite the Error reports bullet to the exact field
list. `SettingsPage` Account tab: one static line.

## Tests
- `tests/lib/report.test.ts`: no DSN → no-ops; dedup by key; scrubber
  strips query strings from Supabase URLs.
- `tests/lib/invariants.test.ts`: one case per predicate, both sides.
- `tests/lib/query.test.ts`: cache `onError` reports non-auth errors
  and skips 401s (mock `report`).
- `tests/pages/ShipPage.test.tsx`: a loadout row without slot rows
  reports `crafted-without-mix` once across re-renders and still
  renders the average.

## Verification
`docker compose run --rm web bash -c "set -o pipefail; npx tsc -b &&
npx vitest run tests 2>&1 | grep -E 'Tests |Test Files'"`, then a
deliberate `throw` behind a dev-only query param on a preview deploy
shows up in Sentry with the right release. Remove the throw.
