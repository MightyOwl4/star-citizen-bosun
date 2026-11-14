# Lenses & Organisations — feasibility study & architecture pre-plan

**Status: PARKED (planned expansion).** Researched 2026-08-19; reserved
spec numbers `specs/shared/021-lenses/` and `specs/shared/022-organisations/`.
No code depends on this yet, but the "Adopt now" guardrails below should
steer ongoing inventory work so the expansion stays buildable.

## Vision

Bosun is single-user today, but the target is a "loose conglomerate" —
Foundation-era traders: independent players who keep ownership of their
stock while contributing visibility of it to a shared pool. SC offers no
org tooling; the "bank/warehouse account" pattern player orgs use is
clumsy, slow, and too hierarchical. Two features realize the vision:

- **Lenses** — named filtered views over MY inventory: include/exclude
  material selectors + quality windows + quantity caps + personal
  reserves ("Iron up to q900, all Alu, all Titanium, but keep 2 SCU of
  950+ for me").
- **Organisations** — anyone creates one (starts empty); invite by code;
  each member assigns a lens; their inventory "leaks" through their
  lenses in priority order (exactly like wishlist allocation today);
  org-level wishlists visible to all members; every member sees the org
  inventory.

## Decisions locked (2026-08-19)

1. **Org inventory is a virtual view only** — the sum of what members'
   lenses expose, recomputed from their real holdings. Nothing is ever
   transferred; a member leaving takes their stock with them.
2. **Exclusive, first-match leak** — each unit of stock flows to the
   first lens matching it in the owner's priority order; two orgs never
   count the same iron.
3. **Wishlist always first** — personal wishlist reservations outrank
   all lenses; lenses divide the surplus. (A unified ranking is
   expressible later via the claim comparator.)
4. **Free tier is the design floor** — nothing may *require* Pro — but
   the $25 Pro plan is an accepted stretch goal if the project lifts
   off: 16× storage (8 GB), 50× egress (250 GB), no pausing, built-in
   backups.

## Feasibility verdict

Free plan reality (verified 2026-08): 500 MB DB on a shared-CPU /
500 MB RAM instance, 5 GB egress/mo, unlimited API requests, 50k MAU,
200 concurrent Realtime connections. Assumptions: holdings 200–2000
rows/user; org ≤ 20 members; contributions 50–500 rows/member/org; caps
below in force.

| Concern | Verdict | Numbers |
|---|---|---|
| DB storage | **GREEN** | ~250 B/contribution row incl. index. Worst realistic 200 users × 3 orgs × 500 rows ≈ 75 MB; typical ≈ 20 MB. Wall at ~2000 heavy users → Pro relief valve. |
| Egress | **GREEN with levers** | Cold org fetch: 10k rows ≈ ~200 KB gzipped; typical ~30 KB. 20 heavy members ≈ 1.2 GB/mo. Levers: org staleTime 5–15 min, manual refresh, column projection, delta-fetch on `computed_at`. Never ship raw holdings. |
| Compute | **GREEN** | Org reads = PK/index scans behind an initplan membership check; writes = delta-only upserts. The allocation engine stays client-side TS — zero added DB compute. |
| MAU / Realtime | **GREEN / deferred** | 50k MAU is orders of magnitude away; Realtime (200 conns) is a compatible later add on `org_contributions` — nothing re-architects. |
| Runtime visualization | **GREEN** | Client aggregates ≤10k pre-aggregated rows in a `useMemo` — same order as today's `aggregateCraftingMaterials` over 2k holdings. |

**Verdict on "ad-hoc table per inventory + propagation code"** (the
original instinct): materializing is right, adopted with two
corrections. (a) ONE shared `org_contributions` table, not per-org DDL —
dynamic DDL breaks the migration runner, the RLS audit, and the
PostgREST schema cache. (b) No server-side propagation — that would mean
reimplementing the ~490-line, heaviest-tested allocator
(`web/src/lib/wishlistAllocation.ts`) in SQL: a second engine,
guaranteed divergence. The owner's own client recomputes and publishes.

## Architecture (data flow)

```
[member's client, when own data changes]
  holdings (own, fetchAllPages)
    ▼
  ONE global allocation pass (pure TS, extends wishlistAllocation):
    stock pool
      → personal wishlist claims (existing tier/offset/position order)
      → personal reserves (lens 'reserve' rules — withheld from lenses,
        NOT reserved from the user)
      → lenses in the user's org-priority order, DRAINING the pool
      → remainder stays private
    outputs: A) reservedByHolding (unchanged contract)
             B) contributionsByOrg
    ▼
  RECONCILER (client): fetch own stored org_contributions → diff vs
  computed (round2 both sides, deterministic order) → batch upsert
  changed + delete stale keys only; a no-op diff writes nothing
    ▼
  org_contributions (org_id, user_id, subject_uuid, quality, qty, unit,
  computed_at) — writable only by the row's user, readable by members
    ▼
[other members] org page: fetchAllPages by org_id → useMemo aggregation
  → org inventory view with per-member "as of <computed_at>" age badges

org wishlists: org_wishlist_entries read/written directly via
membership RLS — tiny, no materialization needed.
```

Key properties:

- **The reservations invariant survives.** "The allocator sees ALL
  holdings, never a filtered view" (`web/src/lib/api/reservations.ts`)
  holds because lenses are appended *stages* of the one global pass, not
  input filters. `reservedByHolding` stays the universal output consumed
  by Materials/Trade/WTS; contributions are a second output.
- **Contributions change only when the owner's data changes**, and all
  holdings mutations originate from the owner's client today (web
  mutations, client-called `craft_item` RPC, transit merges; the desktop
  app writes only `refinery_orders`). The reconciler is idempotent and
  self-healing.
- **Locations are aggregated away** in contributions (privacy + row
  count); per-location sharing deferred as a spec decision.
- **Trust model:** contributions are client-computed *claims*; the app
  never moves in-game goods, so a lying client = a lied-to spreadsheet.
  Social remedy (kick). Documented as accepted — unsolvable without a
  server; nobody should later "fix" it with verification that cannot
  exist on this architecture.

## Schema sketch

A new RLS pattern **(C) membership** joins the repo's two established
shapes (A own-rows, B parent-exists): `(select is_org_member(org_id))`.

### 021 — Lenses (own-rows only, zero new RLS machinery)

```sql
create table lenses (
  id bigint generated always as identity primary key,
  user_id uuid not null references users (id) on delete cascade,
  name text not null,
  position integer not null default 0,   -- priority across user's lenses
  created_at timestamptz not null default now(),
  unique (id, user_id)                   -- composite FK target for 022
);

create table lens_rules (
  id bigint generated always as identity primary key,
  lens_id bigint not null references lenses (id) on delete cascade,
  kind text not null check (kind in ('include','exclude','reserve')),
  subject_uuid uuid,                     -- material-or-item; NULL = all
  quality_min smallint check (quality_min between 0 and 1000),
  quality_max smallint check (quality_max between 0 and 1000),
  max_quantity numeric check (max_quantity > 0),
    -- include: leak cap · reserve: withheld qty
  unit text check (unit in ('scu','count')),
  position integer not null default 0    -- rule precedence within lens
);
```

Rule vocabulary (relational rows, no JSONB; `craft_preset_values`
precedent): *include* = subject/all + quality window + quantity cap;
*exclude* carves out of a broader include; *reserve* = pre-pass
withholding (qty + quality floor) from THIS user's lenses only — it
never appears in `reservedByHolding` (it is unshared stock, not
spoken-for stock).

### 022 — Organisations

```sql
create table orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table org_members (
  org_id uuid not null references orgs (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  lens_id bigint,
  position integer not null default 0,   -- user's priority of this org
  joined_at timestamptz not null default now(),
  primary key (org_id, user_id),
  foreign key (lens_id, user_id) references lenses (id, user_id)
    on delete set null   -- guarantees the assigned lens is the member's
);

create table org_invites (
  id bigint generated always as identity primary key,
  org_id uuid not null references orgs (id) on delete cascade,
  code text not null unique,   -- Discord-style; no user search, no email
  created_by uuid not null references users (id) on delete cascade,
  expires_at timestamptz not null,
  max_uses integer not null default 5 check (max_uses between 1 and 50),
  uses integer not null default 0,
  created_at timestamptz not null default now()
);

create table org_contributions (
  org_id uuid not null,
  user_id uuid not null,
  subject_uuid uuid not null,            -- version-free, as holdings
  quality smallint check (quality between 0 and 1000),
  quantity numeric not null check (quantity > 0),
  unit text not null check (unit in ('scu','count')),
  computed_at timestamptz not null default now(),
  foreign key (org_id, user_id) references org_members
    on delete cascade  -- leave/kick/delete_account cascade structurally
);
-- merge key (holdings_merge_key precedent; PKs reject nullable cols):
create unique index org_contributions_key on org_contributions
  (org_id, user_id, subject_uuid, quality) nulls not distinct;
create index org_contributions_by_org on org_contributions (org_id);

create table org_wishlist_entries (      -- org-owned wishlist mirror
  id bigint generated always as identity primary key,
  org_id uuid not null references orgs (id) on delete cascade,
  created_by uuid references users (id) on delete set null,
  blueprint_uuid uuid not null,          -- no catalog FK, as always
  count integer not null default 1 check (count >= 1),
  tier smallint not null default 1 check (tier between 0 and 2),
  position integer not null default 0,
  created_at timestamptz not null default now()
);
-- v1: no preset_id — presets are own-rows-readable, invisible to peers
```

RLS shapes:

- `is_org_member(p_org uuid)` — SECURITY DEFINER boolean probe (breaks
  self-recursion on org_members; the standard Supabase membership
  pattern), pinned `search_path`, authenticated-only EXECUTE.
- `orgs`: select member-or-creator; insert `created_by = auth.uid()`;
  update/delete owner-only.
- `org_members`: select members; insert via `join_org()`/create-org
  flow; delete = self (leave) or owner (kick); update = own
  lens_id/position only.
- `org_invites`: owner-only CRUD. Redemption never SELECTs —
- `join_org(p_code text) returns uuid` — second SECURITY DEFINER RPC
  (RLS cannot express "caller knows the code" pre-membership): validates
  code/expiry/uses, increments, inserts membership, enforces
  members-per-org and orgs-per-user caps.
- `org_contributions`: select members; insert/update/delete own rows AND
  member.
- `org_wishlist_entries`: all members.

`rls-audit` whitelist edits (`tools/data-sync/tests/rls-audit.test.ts` —
each a conscious security review): AUTH_WRITE +7 tables; SECDEF 3 → 5
(`is_org_member`, `join_org`); `delete_account` body reviewed —
sole-owner orgs: promote the oldest member if others exist, else delete
the org with the account (spec sign-off pending).

## Allocation pipeline — how `wishlistAllocation` generalizes

The engine's core asset is the shared `remaining: Map<stockRowId, qty>`
pool with greedy ordered drain. Generalization = make the pool
first-class:

1. **Stage 1 — personal wishlist**, unchanged semantics (tier ASC →
   offset DESC → position ASC → ordinal ASC; range is a goal, not a
   filter), but the pool becomes injectable/returnable.
2. **Stage 2 — personal reserves** withhold from the pool *as seen by
   lens stages* (best-quality-first within the floor); the user keeps
   full private access to withheld units.
3. **Stage 3 — lenses**: per (org, lens) in `org_members.position`
   order, apply include/exclude with quality windows and caps, emit
   contribution rows, DRAIN the pool (exclusivity).
4. **Outputs**: `reservedByHolding` (byte-identical contract) +
   `contributionsByOrg` (for the reconciler) + **`leakedByHolding`**
   (Map<holdingId, qty> of lens-committed stock). The third output
   exists for the Trade screen (and WTS export): stock leaked to an org
   is not *reserved* — you still own it freely — but selling it silently
   misleads the org that plans around it. Trade must understand lenses:
   show leaked amounts alongside reserved ones and extend the "free
   stock only" toggle to subtract them (same two-mode pattern
   `TradeMarketView` already uses for reservations).

Transits stay OUT of lens pools (in-transit cargo is already invisible
to `useHoldings`); contributions dip during transit and self-heal on
merge. The alternative (a lens flag `include_in_transit`) is deferred.

## Freshness / consistency

- `useContributionReconciler` mounts app-shell-level when the user has
  ≥1 org: waits for input queries to settle, ~2 s debounce, compute →
  diff (**round2 BOTH sides** — float drift here means an infinite
  upsert loop) → delta-only batch upsert/delete. The fixed-point
  property gets a test: reconcile twice → the second is a no-op.
- Staleness: owner online = seconds behind; offline = stale-but-was-true
  with a visible per-member age badge. A member who never returns breaks
  nothing; the owner can kick (the composite FK cascades their rows).
- Multi-device: both compute from the same server holdings; merge-key
  upserts are last-writer-wins and convergent — worst case one flap.

## Caps (client-enforced + cheap DB backstops / `join_org` checks)

| Cap | Default |
|---|---|
| Lenses per user | 10 |
| Rules per lens | 50 |
| Orgs joined per user | 3 |
| Orgs created per user | 2 |
| Members per org | 20 |
| Contribution rows per (user, org) | 1000 (client truncation, largest first) |
| Invites | expiry ≤ 7 d, max_uses ≤ 50, ≤ 10 live codes/org |

Values need spec sign-off; the storage/egress math above depends on
them.

## "Adopt now" guardrails for ongoing inventory work

These keep the expansion buildable without a big-bang refactor later.
Ordered by urgency:

1. ✅ *(done 2026-08-19, 00042)* **Atomic holdings upsert RPC** — replace `useUpsertHolding`'s
   read-then-write (`web/src/lib/api/materials.ts` carries the IOU
   comment) with a security-invoker `upsert_holding()` function
   (`craft_item` pattern — no SECDEF whitelist change). Effort S.
2. ✅ *(done 2026-08-19, holdingsChanged())* **Single holdings-mutation choke point** — route every holdings
   mutation's `onSuccess` through one shared helper (future
   `lib/api/holdingsMutations.ts`: invalidate + eventual
   `markContributionsDirty()`). No-op plumbing now; the reconciler
   attaches at one seam. Effort M.
3. ✅ *(done 2026-08-19, + blueprint flags)* **`fetchAllPages` on currently-uncapped reads** —
   transits/trades/wishlist/presets/refinery hooks silently truncate at
   1000 rows today; latent bug worth fixing regardless. Effort S.
4. ✅ *(done 2026-08-19)* **Allocator pool extraction** — `makeStockPool(stock)` +
   `allocateWishlist(entries, pool)`; export the claim comparator. Zero
   behavior change; the heaviest-tested file stays green. Effort S–M.
5. ✅ *(done 2026-08-19, reserved as comment)* **queryKeys org dimension** — reserve `['org', orgId, …]` and
   `['lenses', userId]` shapes in `web/src/lib/query.ts`. Effort XS.
6. ✅ *(done 2026-08-19; merges now sum server-side in numeric)* **round2 at every quantity write** — the reconciler's diff
   correctness depends on it; audit mutation payloads once. Effort XS–S.
7. **T21 credential scoping turns urgent pre-orgs** — the sync
   credential is full-owner and the desktop token is a full user
   credential; once accounts publish to orgs, a leak misleads third
   parties, not just the owner. Track before 022 ships.
8. **Naming hygiene** — UI label "Organisation", code/schema prefix
   `org`. Note: "lens" already appears in spec 002 in the casual UI
   sense ("the inventory's primary lens") — the glossary must claim the
   term formally.

## Phasing

**021 — Lenses** (solo, single-user value, derisks the engine): tables
`lenses` + `lens_rules` (own-rows RLS, whitelist +2 only); lens editor;
lens as a saved Materials filter; **lens-scoped WTS export**
(immediately useful for manual trading posts); reserves live; Stages 2–3
implemented and fixture-tested with a local "what this lens leaks"
preview — written nowhere. The Trade screen learns `leakedByHolding`:
leaked amounts shown alongside reserved, "free stock only" subtracts
both. Ships adopt-now items 1–6 alongside.

**022 — Organisations**: org tables + `is_org_member`/`join_org` (SECDEF
review) + `delete_account` review; reconciler on the item-2 seam; org
pages (inventory with age badges, members, org wishlist); invite flow;
caps. Deferred: Realtime, per-location contributions, org wishlist
presets, roles beyond owner/member.

Lenses-first means that by the time any multi-user surface exists, the
entire allocation semantics (precedence, reserves, exclusivity) is
already user-validated single-player.

## Risk register

1. **RLS perf**: holdings RLS is UNTOUCHED — org reads never join
   holdings; membership checks are initplan subqueries on an indexed
   tiny table.
2. **Egress runaway** → org staleTime / manual refresh / column
   projection / delta-fetch; Pro plan as relief valve.
3. **Reconciler write-loop** → round2 both sides, deterministic sort,
   delta-only writes, kill-switch in `user_settings`, fixed-point test.
4. **Stale contributions mislead others** → visible `computed_at` age,
   advisory framing in UI copy.
5. **False contributions (malicious client)** → accepted; social remedy;
   documented so nobody "fixes" it with impossible server verification.
6. **SECDEF surface growth** → two reviewed additions; the audit test is
   extended in the same commit.
7. **Invite-code leak** → expiry/uses caps; a kicked intruder keeps
   nothing (reads are live, not synced).
8. **Lifecycle orphans** → composite FK cascades handle leave, kick, and
   account deletion; sole-owner policy decided in spec.

## Open product questions for the spec phase

1. Transits in lens pools (default: out).
2. Location dimension in contributions (default: aggregated away).
3. Org wishlist quality semantics (v1 no preset link vs org-owned
   per-slot quality rows).
4. Sole-owner account deletion: delete the org vs promote the oldest
   member.
5. Cap-value sign-off.