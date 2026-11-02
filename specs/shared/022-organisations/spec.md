# 022 — Organisations: the loose conglomerate

**Status**: SIGNED OFF 2026-10-24 (all defaults confirmed) · **Scope**:
web + migrations (+ one app-wide precision change). Number reserved 2026-08-19 together with
`021-lenses`. Research and architecture pre-plan:
`docs/lenses-orgs-feasibility.md` (feasibility GREEN on the free tier;
"adopt now" guardrails 1–6 shipped 2026-08-19). 021 shipped 0.8.0/0.8.1
and user-validated the whole allocation semantics single-player; the
live-share reconciler (`LensShareSync`) was 022's pattern dry run —
including the lesson that payloads round-tripped through the database
must be compared field by field, never as serialized strings.

## What & why

An **organisation** is a virtual shared inventory for independent
traders — Foundation-era loose conglomerate. Members keep ownership of
their stock; what their attached lens exposes "leaks" into the org
pool as **contributions**: advisory visibility, not custody. Anyone
can create an org (starts empty); invites are by code; leaving takes
your stock with you because nothing ever moved.

On top of the shared view, orgs coordinate *collecting things*: an
org wishlist whose fulfillment is **consent-based** — members pledge
exact quantities, hand them to a **wishlist lead**, and the lead
confirms receipt. A **hero board** keeps who-delivered-what in the
open, permanently.

## Decisions locked (2026-08-19 and 2026-10-24, with the user)

1. **Org inventory is a virtual view only.** The sum of what members'
   lenses expose, recomputed from their real holdings. Nothing is
   transferred by the app, ever.
2. **Exclusivity is an org-attachment rule.** Each unit of stock flows
   to the first org attachment matching it in the owner's org-priority
   order; two orgs never count the same iron. Lenses themselves never
   interact (021, locked); `lenses.position` stays display-only.
3. **Personal wishlist always outranks lenses.** Lenses divide the
   surplus.
4. **Trust is social.** Contributions are client-computed claims; a
   lying client is a lied-to spreadsheet. Remedy: kick. Nobody later
   "fixes" this with server verification that cannot exist on this
   architecture.
5. **Free Supabase tier is the design floor.**
6. **Co-ownership (2026-10-24).** Two membership levels only. *Owner*:
   full access — org wishlists, member management, org lenses + their
   share links, destroy the org. Owners are plural so the org is never
   blocked by a single person being offline. *Member*: see org
   holdings/wishlists/dashboards, and optionally attach one of their
   lenses — which makes them a *contributing* member (can pledge);
   without one they are a *viewing* member (2026-10-24: broad
   audiences welcome — the FPS division browsing industry's shelf).
   Contribution is a state, never a third role.
7. **Org wishlist fulfillment is consent-based — pledges, never
   auto-draining (2026-10-24).** Three reasons, in order: (a) a fair
   automatic split across members has no authoritative computer —
   every client sees only others' contributions, not their holdings,
   and any "system decides" variant is a multi-writer allocation race;
   (b) auto-locking crosses from visibility into control, which
   decision 1 forbids — "you can see it" must never read as "you own
   it"; (c) packaging is human knowledge (a 4-SCU box vs a pile of
   sub-1s) — the pledger knows what they can actually deliver, the
   system only does the arithmetic hints.

## Roles

- **Owner** — create/edit/remove org wishlist entries; assign a
  wishlist lead per entry and an optional org default lead; invite,
  kick, promote to owner, demote (never the last owner); manage the
  org lenses and their share links; rename/destroy the org. Owners see
  the **member roster with attachment status** — who is contributing
  (lens attached, current exposure, freshness) and who is viewing —
  and can **force-detach a member's lens**: the gentler moderation
  lever below "kick" (decision 4's remedy for a lying spreadsheet),
  demoting them to viewer. Detach removes their contributions from the
  pool immediately (rows are keyed to the attachment and go with it),
  cancels their *pending* pledges (handed-over and confirmed ones stay
  — those are history), and notifies the member in-app. A detach can
  drop the org back to draft; that's the computed state working as
  intended.
- **Member** — view everything (org inventory, wishlists, hero board,
  dashboards), and optionally attach exactly one of their own lenses
  per org. That attachment is a *state switch*, not a third role:
  - a **contributing member** (lens attached) feeds the org pool,
    orders their own org attachments (the exclusivity priority),
    pledges against needs, and marks pledges handed over;
  - a **viewing member** (no lens) just sees — the FPS division
    watching what industry holds. Viewers cost one membership row and
    read traffic, so they can be plentiful; contributors are what the
    free-tier math is computed against, so they stay tightly capped.
- **Last-owner departure** (leave or account deletion): the
  longest-standing remaining *contributing* member is promoted to
  owner (falling back to the longest-standing member of any kind); the
  org dies only with its last member.

## Org inventory (contributions)

- A member's client computes what their attached lens exposes — after
  personal wishlist claims and pledge allocations upstream — and
  publishes it as contribution rows; the reconciler writes deltas only
  and is idempotent (fixed point: reconciling twice, second pass
  writes nothing).
- The org inventory page aggregates contributions per material +
  quality (the Materials tier-grid voice), with a per-member freshness
  badge ("as of …") — an offline member's numbers are
  stale-but-were-true, visibly.
- **Locations are aggregated away** in contributions: members see
  what, not where. Per-location sharing is a possible later feature,
  not v1.

## Org wishlist, pledges, lead, hero board

- **Entries** are owner-curated crafting goals (blueprint + count +
  tier, like the personal wishlist's). Members see the derived
  material needs — the same requirements math the personal wishlist
  already does.
- **Pledges**: any member pledges an exact quantity of a specific
  material need (subject + quality + quantity, 3-decimal precision —
  "that 0.682 box" pledges as 0.682, and the org knows precisely what
  it gets). The pledge dialog offers hints: remaining need, equal
  share, your exposed stock; the number is always the human's call.
- **Pledge allocation on the pledger's side**: a pledge claims the
  actual boxes backing it in the pledger's own allocator — ranking
  personal wishlist → pledges → lenses — and shows up on Materials and
  Trade alongside wishlist reservations, so you never sell the wrong
  box. ("Free stock only" subtracts pledged stock too.)
- **Lifecycle**: *pledged* ("consented") → *handed over* (the pledger
  marks the goods physically transferred to the lead; the app offers
  to deduct the quantity from their holdings) → *confirmed* (the
  wishlist lead confirms receipt — for the record, the lead's
  confirmation is the authoritative "delivered"). A pending pledge can
  be edited or withdrawn; handed-over and confirmed rows are permanent
  history.
- **Wishlist lead**: the member who physically collects the mats and
  stores them for the org (the org has no storage of its own — the
  lead's hangar is the org storage, socially). Assigned per entry;
  falls back to the org's optional default lead. Only the lead
  confirms deliveries on their entries.
- **Hero board**: on the org wishlist, the contributors list — who
  pledged what, with status (consented / handed over / delivered) —
  visible to all members and kept as history after fulfillment.
- **Notices**: in-app only (no push infrastructure): a badge on the
  org surface when org wishlist needs exist that you haven't pledged
  to, and for the lead when hand-overs await confirmation.

## Org lens & org share links

An org can define **org lenses** (up to 5, same cap as personal — a
shop can run several with different focus) — the 021 rule chain, run
over the org contributions pool instead of personal stock — and
publish them through the 021 share-link machinery (named links, live /
snapshot / one-off, the same public page). Owner-managed. For live
links, any owner's client keeps the payload fresh (all owners compute
from the same contributions; last-writer-wins converges). Share links
exist only for non-draft orgs (see Draft orgs below).

## Dashboards

- **Org contribution dashboard**: per member, current exposure
  (what their lens contributes now) and delivery history (confirmed
  pledges — totals and recent), feeding the same social-accountability
  loop as the hero board.

## Quantity precision: 2 → 3 decimals (prerequisite, app-wide)

Pledging exact boxes needs it (0.682), and holdings should carry what
the game shows. The app's rounding discipline moves from round2 to
round3 everywhere quantities are written, diffed, or displayed; the
reconciler fixed-point property must hold at the new precision. OCR
keeps scanning 2 decimals (the refinery screen gives no more); manual
edits can carry 3. Ships before or with the first 022 migration.

## Invites

Owner mints a code with expiry and max uses; no user search, no
emails. What's handed out is a **link** (`/i/<code>`), not a mouthful
of a code (2026-10-24): clicking it lands on an invitation page with a
join confirmation. Redemption enforces org caps.

**The invitation page is login-gated for moderation's sake**: a
logged-out visitor sees only "you received an invitation to join an
organisation on Bosun — log in to see the details", never the org's
name, description or links — so invite links are useless as anonymous
billboards. Logged in, the page shows the org profile (below), member
count, and the join button; invalid/expired codes say so plainly.

## Org profile (2026-10-24)

Three optional attributes, owner-edited, shown on the org page and the
(logged-in) invitation page:

- **description** — up to 500 chars of plain text;
- **Discord link** — `discord.gg/…` / `discord.com/invite/…` only;
- **SC org link** — `robertsspaceindustries.com/…` only.

The host restrictions are DB-enforced: these fields face invitees, and
pinning the hosts kills generic-URL abuse without a moderation queue.

## Draft orgs (anti-abuse, 2026-10-24)

A one-member "org" is just a person with extra share links — the cheap
way around personal link caps and the moderation surface. So an org is
a **draft** until it has at least **two contributing members** (one
member attaches at most one lens per org, so two attached lenses means
two real contributors; viewers don't count toward leaving draft). Draft is a *computed* state, not a one-way promotion:
an org that falls back below the threshold (member leaves, lens
detached) is a draft again.

While draft:

- **No org share links** — minting is blocked, and existing links stop
  resolving (the public RPC checks; live payload sync pauses). This is
  what makes bootstrap-then-kick pointless.
- The **org lens itself can be built** and previewed by members —
  owners set up the shop window before inviting people; it's
  member-visible only, so it isn't an abuse surface.
- Everything else (invites, wishlist, pledges) works normally — a
  draft org is a perfectly good two-friends-warming-up org.

## Caps (signed off 2026-10-24)

| Cap | Default |
|---|---|
| Orgs joined per user | 10 (viewing is cheap; creating = joining as owner, so this bounds creation too) |
| Orgs *contributed to* per user (lens attached) | 3 — the exclusivity drain order spans only these |
| Members per org | 100 (viewers included) |
| Contributing members per org (attached lenses) | 20 — what the free-tier math was computed against |
| Contribution rows per (user, org) | 1000 |
| Org lenses per org | 5 (same as the personal cap — e.g. shop lenses with different focus) |
| Share links per org lens | 10 (as 021) — draft orgs get none (see Draft orgs) |
| Open pledges per member per org | 50 |
| Invites | expiry ≤ 7 d, ≤ 50 uses, ≤ 10 live codes/org |

No "orgs created" cap: with co-ownership, "creator" is not a
meaningful long-term role (2026-10-24). The joined cap bounds
creation, and draft status removes the incentive to mint empty orgs.

## Security gate (before ship)

**T21 — least-privilege sync credential**
(`specs/shared/001-crafting-data-foundation/tasks.md`): once accounts
publish claims third parties act on, the CI credential must stop being
full-owner. `bosun_sync` role with writes on the nine sync tables
only; DDL stays on the owner credential, run manually. First task of
022.

## Out of scope for 022

- Realtime subscriptions (compatible later add on contributions).
- Per-location contributions.
- Roles beyond owner/member.
- Org wishlist per-slot quality targets and preset links (v1 is
  blueprint + count + tier).
- Push/email notifications — in-app notices only.
- Automatic pledge splitting or any auto-reservation of member stock.
- Server-side verification of contributions (see locked decision 4).
- Lens inheritance (021's designated future mechanism, demand-gated).

## Sign-off (2026-10-24 — all defaults confirmed by the user)

1. **Caps table** as above (org lenses 5, created-cap dropped,
   contributor/viewer split: 100 members / 20 contributing).
2. **Pledge ranking**: personal wishlist → pledges → lenses. A pledge
   is a promise made; it outranks passive exposure.
3. **Hand-over deduction**: on "handed over", the app prompts to
   deduct the pledged quantity from the backing holdings —
   yes-with-confirm by default; declining leaves the ledger alone.
4. **Draft orgs**: draft is *computed* (falling below two contributing
   members re-drafts the org and darkens its links); org lenses can be
   built while draft — only sharing is blocked.
