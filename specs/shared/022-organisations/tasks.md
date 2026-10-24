# 022 — Organisations: tasks (dependency order)

Gate and prerequisite first; migrations stage the rest. Every
migration lands with explicit grants + an rls-audit whitelist edit in
the same commit, and is applied to hosted dev + prod on landing.

- [x] **T01 — T21 payoff: `bosun_sync` credential**: role with
  SELECT/INSERT/UPDATE/DELETE on the nine sync tables only (run
  manually on the owner connection, dev + prod); rotate the GH secret
  `SUPABASE_DB_URL`; verify a sync dry pass on dev with the new role
  and that DDL from it fails. Closes 001's T21.
- [x] **T02 — Precision round3**: `quantity.ts` renames `round2` →
  `round3` (factor 1000), `formatQty` follows; compiler-led sweep of
  all importers; allocator/exposure fixtures re-asserted at 3
  decimals. Own commit, before any org migration.
- [x] **T03 — Migration 00068_orgs_core**: `orgs`, `org_members`
  (role owner|member, nullable composite-FK lens attachment,
  per-user `position`), `org_invites`; SECDEF helpers
  `is_org_member` / `is_org_owner` / `join_org` (caps enforced) /
  `org_contributor_count` (the draft test) / `leave_org`
  (last-owner promotion rule); RLS pattern C throughout.
- [x] **T04 — Migration 00069_org_contributions**: contributions
  keyed to the membership (cascade on kick), unique upsert key per
  (member, subject, quality, unit); `detach_lens` RPC (self or
  owner) that nulls the attachment and wipes the rows atomically.
- [x] **T05 — Org hooks + Orgs nav area**: `queryKeys` org factories
  (the reserved `['org', …]` shape); `lib/api/orgs.ts` (create, join
  by code, leave, members, invites CRUD, promote/demote/kick,
  attach/detach, attachment reorder); `/orgs` OrgsPage (joined list
  with role/contributing/draft badges, create, join) + OrgPage
  skeleton with the draft banner.
- [x] **T06 — Contribution reconciler**: `OrgContributionSync`
  (sibling of `LensShareSync`) — attachments in position order over
  one persisted `StockPool` (exclusive drain), free stock = holdings
  − wishlist claims − open pledges; field-by-field round3 diff,
  delta writes only; triggered by `holdingsChanged()`, lens edits,
  attach/detach, pledge changes, mount. Fixtures: fixed point (second
  pass writes nothing), DB round-trip reconciles to zero (0.8.2
  regression), org 2 never sees what org 1 drained.
- [x] **T07 — Org inventory view**: contributions aggregated per
  subject+quality in the tier-grid voice; per-member freshness
  badges; member roster section with attachment status; owner tools
  (invite codes, kick, promote/demote, force-detach two-step).
- [x] **T07b — Invitation links + org profile (00070, 2026-10-24)**:
  user ask after the T07 smoke — invites hand out `/i/<code>` links,
  not codes; the invitation page is a public route with GATED content
  (logged out: the static "log in to see details" line, noindex header
  on `/i/*`; logged in: `invite_preview` SECDEF shop window + join
  confirm). Orgs grow optional description (≤500) + Discord + RSI
  links, host-pinned by CHECK; owner profile editor + member-visible
  profile block on OrgPage. Later migrations shift one number.
- [x] **T08 — Migration 00071_org_wishlist_pledges**: `org_wishlist`
  (owner-curated entries, per-entry lead, org default lead on
  `orgs`), `org_pledges` (pattern A while `pledged`, contributor-only
  insert, 50-cap; `confirm_pledge` SECDEF for the lead; handed-over/
  confirmed rows permanent).
- [x] **T09 — Pledges in the allocator**: new claim stage personal
  wishlist → **pledges** → lenses in `wishlistAllocation`; `pledged`
  rows claim backing stock, `handed_over`+ claim nothing; Materials +
  Trade show pledge allocations beside reservations, "free stock
  only" subtracts both. Existing wishlist fixtures stay green.
- [x] **T10 — Org wishlist UI**: entries + derived material needs
  (existing requirements math); pledge dialog (remaining need /
  equal share / your exposure as hints, 3-decimal input); own-pledge
  lifecycle (edit/withdraw while pledged, mark handed over →
  deduct-holdings prompt, yes-with-confirm); lead confirm; hero
  board per entry (status: consented / handed over / delivered,
  permanent); in-app notice badges (member: unpledged needs; lead:
  awaiting confirmation).
- [x] **T11 — Migration 00072_org_lenses_shares**: `lenses.org_id`
  (XOR with `user_id`), owner-manage/member-read RLS, cap 5;
  `lens_shares` minting blocked for draft orgs; `shared_lens()`
  serves tombstone shape while the org is draft (links darken and
  revive with the computed state).
- [x] **T12 — Org lenses + shares UI**: LensesPage editor componentry
  over the contributions pool; share controls (021 ShareControls)
  disabled-with-reason while draft; `LensShareSync` generalized so
  any owner's client refreshes live org links (paused while draft).
- [ ] **T13 — Contribution dashboard**: per member — current exposure
  and confirmed delivery history (totals + recent), on OrgPage.
- [ ] **T14 — Language & docs**: glossary claims **Organisation /
  contributor / viewer / pledge / wishlist lead / draft org**;
  FRONTEND_ARCHITECTURE touchpoints if any convention grew.
- [ ] **T15 — User smoke**: two-account drill on dev — create org
  (draft), invite + join, second lens attaches → org goes live;
  contributions appear and drain exclusively across two orgs;
  pledge → Materials/Trade show the claim → hand over (deduct
  prompt) → lead confirms → hero board + dashboard update; force-
  detach wipes contributions and re-drafts the org; draft org's
  share link serves the tombstone; viewer sees everything, can't
  pledge.
