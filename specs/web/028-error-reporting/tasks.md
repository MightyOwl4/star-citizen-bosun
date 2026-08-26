# 028 — Error reporting: tasks

- [x] T00 (user) Sentry project, `VITE_SENTRY_DSN` in Vercel (prod +
      preview) and local `web/.env`; `.env.example` gains the empty key.
- [x] T01 `@sentry/react` dependency (container install); `lib/report.ts`
      with `initReporting` / `reportError` / `reportInvariant` /
      `setRoute`, no-op without DSN, scrubbing `beforeSend`; test.
- [x] T02 `ErrorPanel` + `Sentry.ErrorBoundary` in `Providers`;
      `initReporting()` first thing in `main.tsx`; route tag from `Layout`.
- [x] T03 `lib/query.ts` cache-level `onError` for queries and mutations,
      401/JWT-expired skipped; test.
- [x] T04 `lib/invariants.ts` predicates + tests.
- [x] T05 Call sites: ShipPage, SharedShipPage, Stash locations dialog,
      `lib/stash.ts`; ShipPage test for once-per-session reporting.
- [x] T06 Privacy page bullet + Settings/Account line; `vite-env.d.ts`
      env typing; changelog entry.
- [ ] T07 (optional) `@sentry/vite-plugin` source-map upload behind
      `SENTRY_AUTH_TOKEN`; Vercel env; verify readable stack on a preview.
- [ ] T08 Smoke on a preview deploy: forced error → event in Sentry with
      release `web-X.Y.Z`; forced invariant → one event, UI unchanged.
