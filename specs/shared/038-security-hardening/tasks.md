# 038 — tasks

Audit ids in brackets (`docs/security-audit-2026-11-04.md`).

## supabase

- [x] T01 `00078_security_hardening.sql` — [H1 L7] org_pledges: UPDATE
      grant → (quality, quantity); insert policy forbids lifecycle
      columns, cap via `org_open_pledge_count()` probe; `confirm_pledge`
      requires the lead to still be a member. [M1] org_contributions
      UPDATE WITH CHECK carries the contributor gate. [M2] lenses UPDATE
      grant → (name, position). [H3] quantity ≤ 1e9 on
      org_contributions, org_pledges, lens_rules, holdings. [H2]
      slug/code charset CHECKs. [M4] NOT VALID length CHECKs; fleet_share
      payload ≤ 64 KiB; sink_token ≥ 32; integration_events bounds.
      [M5 INFO] `assert_row_cap()` triggers; invite cap probe. [L1]
      child-FK ownership in WITH CHECK (fleet_loadout, locker_slots,
      trades, wishlist_entries, craft_log). [L2] delete_account purges
      holding_changes. [L3] users SELECT → (id, handle). [L4] handle
      fallback drops the email local part. [L7] lead must be a member.
      [L8] org_lens_count gated. [L9] craft_item / guard trigger EXECUTE
      hygiene; market policy-less grants dropped. [L15] lens_shares own
      rows tied to lens ownership.
- [x] T02 `tools/data-sync/tests/rls-audit.test.ts` — whitelists for
      the new SECDEF probes/trigger; new checks: no anon EXECUTE on any
      public function, trigger functions executable by nobody, column
      grants whitelisted.
- [x] T03 rehearse on the compose Postgres (the rls-audit replay),
      pre-flight hosted (charset/length violations), apply to bosun-dev
      then prime via the runner (ledger row included).

## web

- [x] T04 [H3] `OrgLensShareSync`: memoised `live`, non-finite → 0 in
      `contributionsToStock`, no re-arm after a failed PATCH
      (`LensShareSync` gets the same guard).
- [x] T05 [M3 I4] `vercel.json`: CSP report-only (LF hash),
      Permissions-Policy, HSTS.
- [x] T06 [L5] `report.ts`/`query.ts`: uuids redacted from query keys;
      console breadcrumbs dropped.
- [x] T07 [L6] `queryClient.clear()` on sign-out.
- [x] T08 tests for T04/T06/T07; `docker compose run --rm web npm run
      test:run` (targeted files).

## admin

- [x] T09 [H2] `encodeURIComponent` on every path segment; server-side
      slug/id regex. [M6] mutating routes require `x-bosun-admin: 1`
      and a same-origin `Sec-Fetch-Site`; `/api/env` likewise.

## supabase/functions

- [x] T10 [L10] scmdb-sink: field length caps, `ts` type check, generic
      500 bodies.

## desktop (delegated)

- [x] T11 [M7] DPAPI envelope for `auth.json` and config `api_key`s,
      transparent migration from plaintext.
- [x] T12 [L11] OAuth loopback `state`.

## tools / CI / repo (delegated)

- [x] T13 [L12 M8] SHA-pinned actions, explicit `permissions:`,
      `environment: production` on the release job, bot committer
      identity, pinned PyInstaller; `docs/github-rulesets.md`.
- [x] T14 [L13 L14] data-sync: CA-verified TLS when a CA is configured,
      image fetch redirect/size caps, regex escape.
- [x] T15 [INFO] LICENSE (MIT), SECURITY.md, dependabot, relative path
      in `refresh-crafting.ps1`.

## wrap-up

- [x] T16 audit doc: mark each finding with its fix; memory note on the
      cap-trigger idiom.
