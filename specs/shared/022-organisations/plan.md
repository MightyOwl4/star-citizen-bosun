# 022 — Organisations: plan

**Status**: draft 2026-10-24, from the signed-off `spec.md` + the
schema/allocation sections of `docs/lenses-orgs-feasibility.md`. Web +
migrations; desktop untouched (OCR keeps writing 2-decimal values,
which are valid 3-decimal values). The 021 machinery — `lensExposure`,
the pool-extracted allocator, `holdingsChanged()`, `LensShareSync`,
`lens_shares` — is reused, not duplicated.

Order matters: **T21 → precision → migrations → reconciler → pledges →
org lenses/shares → dashboards**. T21 and precision land before any
org table exists.

## 0. T21 — least-privilege sync credential (the gate)

From `specs/shared/001-crafting-data-foundation/tasks.md`: once
accounts publish claims third parties act on, CI must stop holding the
owner key.

- Migration-style SQL (run manually on the **owner** connection, both
  projects): `create role bosun_sync login password …` with
  SELECT/INSERT/UPDATE/DELETE on the nine sync tables only, usage on
  their sequences, nothing else. No DDL — schema changes stay on the
  owner credential, run by hand.
- Rotate the GitHub secret `SUPABASE_DB_URL` to the new role's
  session-pooler string; keep the owner string only in the local
  git-ignored env files.
- Verify: `npm run sync -- --channel LIVE --no-enrich` dry pass on dev
  with the new credential; a deliberate `create table` attempt fails.

## 1. Precision: round2 → round3 (prerequisite, app-wide)

- `web/src/lib/quantity.ts` is the single definition site: `round2`
  becomes **`round3`** (factor 1000) — a *rename*, not an alias, so
  the compiler walks us through all 18 importing files and no stale
  `round2` survives. `formatQty` follows (3-decimal display, still no
  trailing dust).
- The DB stores plain `numeric` — no fixed-scale columns anywhere, so
  no migration. Stored 2-decimal values are already valid 3-decimal
  values; nothing to backfill.
- Reconciler-critical invariant: allocator and exposure fixtures
  re-asserted at the new precision (a 0.001 pledge survives a
  round-trip; fixed-point diffs compare equal at 3 decimals).
- Ships as its own commit before the first org migration.

## 2. Migrations (00068+, staged per feature slice)

All with explicit Data API grants (00061 rule), `rls-audit` whitelist
edits in the same commit, applied to hosted dev + prod immediately.
Membership RLS is **pattern C** via SECURITY DEFINER helpers — tables
never expose themselves to non-members through PostgREST.

### 00068_orgs_core

- **`orgs`** — id, `name`, `default_lead_user_id` nullable,
  `created_at`. Draft status is **computed, never stored**.
- **`org_members`** — id, `org_id` FK cascade, `user_id`, `role` check
  `owner|member`, `lens_id` nullable + composite FK
  `(lens_id, user_id) → lenses(id, user_id)` (the 00062
  `unique (id, user_id)` was built for exactly this — you can only
  attach your *own* lens), `position` (**scoped per user**: the
  member's ordering of their own org attachments = the exclusivity
  drain order), `joined_at`, `unique (org_id, user_id)`. Lens attached
  ⇔ contributing member.
- **`org_invites`** — org_id, `code` unique (client-minted slug
  idiom), `expires_at`, `max_uses`, `uses`, `created_by`.
- **Helpers (SECDEF)**: `is_org_member(org_id)`, `is_org_owner(org_id)`
  (RLS building blocks); `join_org(code)` — validates expiry/uses,
  enforces the DB-side caps (members/org 100, contributing 20 checked
  at attach, joined/user 10), increments uses, inserts membership
  atomically; `org_contributor_count(org_id)` — the draft test
  (`< 2` = draft), used by share policies and `shared_lens`.
- **Owner lifecycle rules**: never demote/remove the last owner
  (constraint via trigger or guarded RPC `leave_org`); last-owner
  departure promotes the longest-standing contributing member, else
  longest-standing member; empty org is deleted.
- Caps that are cheap to bypass but expensive to abuse live in the DB
  (join, attach, invites); cosmetic ones stay client-side with plain
  error copy (021 precedent).

### 00069_org_contributions

- **`org_contributions`** — id, `member_id` FK → org_members **ON
  DELETE CASCADE** (detach/kick wipes the pool instantly — rows are
  keyed to the attachment, per spec), `subject_uuid`, `quality`,
  `quantity`, `unit`, `updated_at`. `unique (member_id, subject_uuid,
  quality, unit)` — the reconciler upsert target. 1000-row cap per
  attachment enforced in the writing client (advisory data, same trust
  model as the values themselves).
- Detach = `update org_members set lens_id = null` **plus** delete of
  that member's contribution rows in one RPC (`detach_lens(member_id)`
  SECDEF: self or org owner) — cascade only fires on membership
  deletion, so detach cleans up explicitly.
- RLS: members read via `is_org_member`; writes own-member-rows only.

### 00071_org_wishlist_pledges (was 00070 — 00070 became the profile+invite-links migration, 2026-10-24)

- **`org_wishlist`** — org_id, blueprint ref + `count` + `tier` (the
  personal wishlist's shape), `lead_user_id` nullable (falls back to
  org default), `position`, `created_at`. Owner-managed (RLS write =
  `is_org_owner`), member-readable.
- **`org_pledges`** — id, `entry_id` FK, `org_id`, `user_id`,
  `subject_uuid`, `quality`, `quantity` (3 decimals meaningful),
  `unit`, `status` check `pledged|handed_over|confirmed`,
  `pledged_at`, `handed_over_at`, `confirmed_at`, `confirmed_by`.
  RLS pattern A for the pledger (insert/edit/withdraw **while
  `pledged` only**); the cross-user transition `confirmed` goes
  through `confirm_pledge(id)` SECDEF (checks caller is the entry's
  lead). Handed-over/confirmed rows are permanent — no delete policy
  reaches them (hero-board history). Pledging requires a lens attached
  (contributor check in the insert policy).
- Open-pledge cap (50/member/org) checked in the insert policy or
  pledge RPC.

### 00072_org_lenses_shares

- **`lenses.org_id`** nullable + check `(user_id is null) <>
  (org_id is null)` — org lenses are rows in the *same* table so
  `lens_rules`, the rule-chain engine, `lens_shares`, and the editor
  UI all come for free. RLS extended: org-lens manage =
  `is_org_owner`, read = `is_org_member`; kind stays `materials`.
  Cap 5 per org (client + count check in insert policy).
- **`lens_shares`**: minting for an org lens requires the org
  non-draft (insert policy via `org_contributor_count`); **`shared_lens(p_slug)`**
  grows the draft check — an org-lens share of a draft org resolves to
  the tombstone shape (existing links go dark when an org re-drafts,
  revive when it recovers; nothing is deleted).

## 3. Contribution reconciler (client — the 022 heart)

`web/src/app/OrgContributionSync.tsx`, sibling of `LensShareSync`
(same mount point, same quiet cadence):

- For the signed-in user's contributing attachments **in their
  `position` order**: start from free stock (holdings − personal
  wishlist claims − open pledge allocations), run `lensExposure` per
  attachment against the **shared drained pool** (`makeStockPool`
  persists across calls — this is the exclusive leak: what org 1 took,
  org 2 never sees).
- Diff against the stored `org_contributions` rows **field by field at
  round3** (the 0.8.2 lesson is pinned in the spec header), write
  **deltas only** (upsert/delete via the unique key). Fixed point:
  reconciling twice, the second pass writes nothing — fixture-tested.
- Triggers: `holdingsChanged()` seam (built for this in 00042-era
  guardrails), pledge mutations, lens-rule edits, attach/detach,
  mount.
- Freshness: `max(updated_at)` per member feeds the "as of …" badge;
  no heartbeat writes (an unchanged pool writes nothing, staleness is
  honest).

## 4. Allocator — pledges as a claim stage

`wishlistAllocation.ts` pool order becomes **personal wishlist →
open pledges → lenses** (signed off):

- A pledge in status `pledged` claims backing stock
  best-quality-first within its exact (subject, quality) — same claim
  grammar as wishlist reservations, new claim kind so Materials/Trade
  can tint it differently.
- `handed_over`/`confirmed` pledges claim nothing — the hand-over flow
  already offered to deduct the holdings (yes-with-confirm; declining
  is the user's own bookkeeping choice).
- Materials + Trade surface pledge allocations beside wishlist
  reservations; "free stock only" subtracts both. Existing
  reservation UI grammar reused (locked lines / chips), org-tinted.

## 5. UI

New nav area **Orgs** (`/orgs`):

- **OrgsPage** — joined orgs (role + contributing/viewing badge,
  draft badge), create org (name only — born draft), join by code.
- **OrgPage** (`/orgs/:id`) — header with draft banner when draft
  ("share links are off until two members contribute"); sections:
  - **Inventory** — contributions aggregated per subject+quality in
    the Materials tier-grid voice; per-member freshness badges;
    locations nowhere (aggregated away by design).
  - **Wishlist** — entries (blueprint, count, tier, lead), derived
    material needs via the existing requirements math; **pledge
    dialog** (hints: remaining need, equal share, your exposed stock —
    the number is always the human's, 3 decimals); **hero board**
    under each entry (pledger, qty, status consented / handed over /
    delivered; permanent); lead-only confirm buttons; "mark handed
    over" for own pledges → deduct-holdings prompt.
  - **Members** — roster with attachment status (lens name, current
    exposure count, freshness) vs viewers; owner tools: invite codes
    (mint/revoke, expiry/uses), kick, promote/demote, **force-detach**
    (two-step confirm; in-app notice to the member).
  - **Lenses** — org lenses (≤5) through the existing LensesPage
    editor componentry pointed at the contributions pool; share-link
    management (021 ShareControls) — disabled with explanation while
    draft.
  - **Dashboard** — per member: current exposure and confirmed
    delivery history (totals + recent).
- **My attachments** — on OrgsPage or Materials: pick which lens each
  org gets, reorder attachment priority (the drain order).
- **Notices** (in-app only): badge on the Orgs nav item — member: org
  needs exist you haven't pledged to; lead: hand-overs awaiting
  confirmation. Derived from queries, no new infrastructure.
- Hooks: `lib/api/orgs.ts`, `orgWishlist.ts`, `orgPledges.ts`,
  `orgContributions.ts` — `queryKeys` gets the long-reserved
  `['org', …]` prefix for real. All bulk reads through
  `fetchAllPages`, deterministic order.

## 6. Org-lens live shares

`LensShareSync` generalizes: live org-lens links are refreshed by
**any owner's client** (all owners compute from the same contributions
pool; last-writer-wins converges). Field-by-field payload compare
(0.8.2), sync paused while the org is draft (the RPC already serves
tombstones then).

## 7. Untouched

Desktop, Realtime, per-location contributions, push/email, server
verification of contributions (locked decision 4), lens inheritance,
`useWishlistReservations`'s contract (pledges slot in beside it, the
allocator still sees ALL holdings).

## Checkpoints

Docker `tsc -b` + `TSC_EXIT` drill; targeted vitest — new
`orgContributions`/pledge-allocation fixtures, existing
`wishlistAllocation` + `lensExposure` suites stay green at round3;
`rls-audit` after every migration; migrations to hosted dev + prod
immediately (standing rule). The reconciler gets the 0.8.2 regression
fixture: a payload round-tripped through the DB reconciles to zero
writes.
