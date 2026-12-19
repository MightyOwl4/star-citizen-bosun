# 066 — tasks

Stage A of `plan.md` (closing the audit's findings). Stages B to E get
their tasks when A is through and the open questions are answered.
F-numbers are from `docs/security-audit-2026-12-18.md`.

## Done in the working tree (2026-12-18) — to commit and apply

- [x] T01 Migration `00117_audit_fixes.sql`: account deletion order,
      nullable `org_wishlist.created_by`, orphaned `holding_changes`
      removed, `orgs` owner-update rule, caps as triggers and on moves,
      invite insert columns, missing-caller guards, `mcp_read` named
      columns (F-07, F-08, F-09, F-11, F-23, F-24, F-26, F-27, part of
      F-28).
- [x] T02 `tools/data-sync/tests/audit-066.test.ts` (11 cases); rules
      audit whitelists updated; one org-lens expectation follows the new
      error text.
- [x] T03 Admin console delete runs the same four deletes in one
      transaction; `docs/moderation-runbook.md` corrected (the dashboard
      route does not cascade).
- [x] T04 `mcp/src/ledger.ts`: `carrier` leaves the transit type.
- [x] T05 Web: `parseSharedStats` at the two org-pool reads and the
      public share read, with unit tests (F-18, first half).
- [x] T06 Root `.gitignore` rules for secrets, keys and certificates
      (F-34).
- [x] T06a Handles (F-10, decided 2026-12-18): migration
      `00118_handles.sql` — `handle_chosen`, the read rule, the sign-up
      trigger, the two share functions; four more cases in
      `audit-066.test.ts`. Web: `lib/handle`, `lib/api/profile`,
      `components/HandlePrompt`, the Settings field, the menu; tests.
- [ ] T07 Commit the above together with the research note, this spec
      folder and the audit document. **Owner's go.**
- [ ] T08 Apply 00117 and 00118 to dev and to production, record them
      in `_migrations`, verify with the catalogue queries of the audit.
      **Follows T07.**
- [ ] T09 A web release carrying the handle prompt and the stats check.
      **Owner's request.** 00118 may be applied before it: the web app
      that is live keeps working, and its users are simply not asked yet.

## Next, no decision needed

- [ ] T10 Web: silent error boundary around the app-level sync
      components; route-level boundaries (F-18, second half).
- [ ] T11 Database: shape check on `org_contributions.stats` (F-18).
- [ ] T12 Web: Sentry integration list, route pattern as the tag,
      breadcrumb and Referer scrub, no slug in invariant reports (F-19).
- [ ] T13 Web: strip a token fragment at start-up; copied links from
      origin, path and query (F-20).
- [ ] T14 Web: "new link" for the SCMDB sink (F-21).
- [ ] T15 Web: content policy with the third image host, then enforced,
      as its own release (F-17).
- [ ] T16 Desktop: Tesseract by full path (F-36).
- [ ] T17 Desktop: capture only with the game in front; no whole frame
      to the helper; idle collecting ends; capture age limit and delete
      button (F-37).
- [ ] T18 Desktop: OCR priority and thread cap; drop the settings
      broadcast (F-38).
- [ ] T19 Desktop: "live universe only" holds events until the
      environment is known; test fed in the real line order (F-39,
      DSK-12). Completes the change already waiting uncommitted.
- [ ] T20 Desktop: log hygiene, token binding, server-side sign-out,
      logbook off at once, helper client without the system proxy, plain
      text labels, sign-in listener details (F-39).
- [ ] T21 Workflows: ancestry check, migrate and push as two jobs,
      `--ignore-scripts`, tag pattern, desktop release environment,
      `uv run --locked` (F-29, F-30).
- [ ] T22 `harbor-update.sh`: tag on `origin/main`, prune tags (F-31);
      the change on the box goes to the owner as commands.
- [ ] T23 Compose mounts narrowed, admin on its own network, loopback
      ports; secrets out of the tree (F-32).
- [ ] T24 `CODEOWNERS`, `SECURITY.md`, MCP Worker length caps and
      generic errors, `refresh-crafting.ps1` removed (F-33, F-34).

## Waits for the owner

- [ ] T30 Production sign-in settings: site URL and the localhost entry
      (F-16). A settings change on production.
- [ ] T31 Handles, the rest: the share dialog and the org join say which
      name will be shown; the desktop window shows the handle.
- [ ] T32 Privacy page, delete dialog, Capture page wording (F-12 to
      F-14) — after questions 3, 4 and 5.
- [ ] T33 `sec.env`: renew what is still valid, remove the file (F-35).
- [ ] T34 Fixtures and third-party names at the tip (F-02 to F-05) —
      question 2 for the screenshots; the rest is Stage B.
