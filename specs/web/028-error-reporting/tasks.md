# 028 — Error reporting: tasks

- [ ] T00 (user) Sentry project, `VITE_SENTRY_DSN` in Vercel (prod +
      preview) and local `web/.env`; `.env.example` gains the empty key.
- [ ] T01 `@sentry/react` dependency (container install); `lib/report.ts`
      with `initReporting` / `reportError` / `reportInvariant` /
      `setRoute`, no-op without DSN, scrubbing `beforeSend`; test.
- [ ] T02 `ErrorPanel` + `Sentry.ErrorBoundary` in `Providers`;
      `initReporting()` first thing in `main.tsx`; route tag from `Layout`.
- [ ] T03 `lib/query.ts` cache-level `onError` for queries and mutations,
      401/JWT-expired skipped; test.
- [ ] T04 `lib/invariants.ts` predicates + tests.
- [ ] T05 Call sites: ShipPage, SharedShipPage, Stash locations dialog,
      `lib/stash.ts`; ShipPage test for once-per-session reporting.
- [ ] T06 Privacy page bullet + Settings/Account line; `vite-env.d.ts`
      env typing; changelog entry.
- [ ] T07 (optional) `@sentry/vite-plugin` source-map upload behind
      `SENTRY_AUTH_TOKEN`; Vercel env; verify readable stack on a preview.
- [ ] T08 Smoke on a preview deploy: forced error → event in Sentry with
      release `web-X.Y.Z`; forced invariant → one event, UI unchanged.
