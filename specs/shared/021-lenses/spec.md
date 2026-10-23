# 021 — Lenses: what of mine the world may see

**Status**: spec draft 2026-10-23 · **Scope**: web + one migration.
Number reserved 2026-08-19 together with `022-organisations` (shared
scope: the pair defines the future cross-user data contract). Research
and architecture pre-plan: `docs/lenses-orgs-feasibility.md` — the
feasibility verdict is GREEN and its "adopt now" guardrails 1–6 are
already in the codebase (00042 upsert RPC, `holdingsChanged()` seam,
pool-extracted allocator, round2 writes).

## What & why

A **lens** is a named, saved selection over the player's own stock:
which materials are in (include/exclude), within which quality
windows, up to what quantity — and what is held back for the player
personally (**reserves**). "Iron up to q900, all Aluminum, all
Titanium, but keep 2 SCU of 950+ for me."

Lenses are the single-player half of the Organisations vision
(Foundation-era loose conglomerate — members keep ownership, share
visibility). Shipping lenses first gives immediate solo value and
user-validates the entire allocation semantics before any multi-user
surface exists:

- **A saved Materials filter** — view your stock through a lens.
- **A WTS listing generator** — export what a lens exposes as a
  paste-ready trading-post text (immediately useful on Discord
  trade channels, no org required).
- **A lens share link** — publish what a lens exposes as a link,
  the ship-loadout share pattern (027e snapshots): lenses have a
  life outside orgs entirely.
- **Reserves that actually hold** — reserved stock is invisible to
  every lens, with full private access untouched.
- **A truthful preview** — "what this lens exposes", computed with
  the same wishlist-first pipeline orgs will consume. In 021 the
  result is written nowhere; it is a local preview.

## Decisions locked (2026-08-19, with the user — do not revisit)

1. **Personal wishlist always outranks lenses.** Wishlist reservations
   claim stock first; lenses divide the surplus.
2. **Exclusivity is an org-attachment rule, not a lens rule**
   (refined 2026-10-23, see below). Two *orgs* never count the same
   iron — the contribution pipeline in 022 drains stock per org in
   the user's org-priority order. Lenses themselves never interact.
3. **Reserves are withheld, not reserved.** A reserve rule hides
   stock from *its own lens*; it never appears as "reserved" in
   Materials/Trade — the player keeps free use of it.
4. **Free Supabase tier is the design floor.**

## Rule vocabulary (user-facing)

A lens is an ordered list of rules, three kinds:

- **Include** — a material/item (or "everything"), optional quality
  window, optional quantity cap.
- **Exclude** — carves a hole out of a broader include (e.g. include
  all metals, exclude Quantainium).
- **Reserve** — withhold up to N of a subject (optionally "best
  above quality X") from *this lens* — "expose the rest, keep 0.5
  of the q970 for me".

Rules are relational rows, not freeform text; precedence within a
lens is rule order.

### A lens is a pure outbound filter (brainstormed 2026-10-23)

- **Lenses are self-contained and never interact.** Each lens is an
  independent window onto the same free stock (free = after wishlist
  reservations, always). An org lens hiding q1000 Iron takes nothing
  away from a friends lens that exposes everything. KISS: no global
  reserve layer, no fall-through special cases, no cross-lens
  arithmetic in 021 at all.
- **Traceability is the design goal**: "why can't they see my iron"
  must be answerable by reading ONE lens's rule list top to bottom —
  a hidden global layer would be a nightmare for non-nerdy users.
- **Want a lens-wide personal reserve?** The designated future
  answer is **lens inheritance** (extend a base "reserve" lens; its
  rules become *visible* in every child), parked until demand shows.
  Semantically cleaner than any global mechanism, so no other
  mechanism will be built. Schema keeps a one-column seam
  (`parent_lens_id`), not added in 021.
- **Overlap is legal.** A share link and an org (later) may expose
  the same stock: a share link is an *advert* ("what I have"), a
  contribution is a *claim* ("what you can plan around"). Only
  claims need exclusivity, and only claims get it (022's drain).
- `lenses.position` is display order only; the drain order in 022
  lives on the org membership (`org_members.position`), as the
  feasibility schema already had it.

## Decisions clarified with the user (2026-10-23)

1. **Lenses live on the Materials page** — a lens is a view over
   holdings, so it lives where holdings live; usable as a saved
   filter in place. No own nav route. *(Superseded by the UI rework
   below: management moved to its own Storage tab; Materials keeps
   the view-through filter only.)*
2. **Share via link is in scope for 021.** "Similar to ship loadout"
   — the 027e snapshot pattern. This is why lenses matter even to a
   player who never joins an org.
3. **Caps: 5 lenses per user, 30 rules per lens.** (Raising later is
   painless; lowering strands data. Feasibility math only gets
   lighter at these values.)
4. **In-transit cargo stays out of lens pools.** Exposure dips during
   transit and self-heals on arrival, exactly like holdings today.
5. **Trade integration deferred past 021.** Lenses themselves are
   "just an outbound filter"; a leak goes nowhere until orgs exist.
   User's forward note for 022: Trade should probably learn about
   amounts reserved by *org wishlists* — needs its own think-through;
   don't design it here.

## UI rework + lens kinds (user feedback 2026-10-23, same day)

First build was "functionality top, UI underwhelming". Reworked:

1. **Lenses get their own second-level Storage tab** (after History):
   the management home. With no lenses defined, the tab shows an
   informational notice (what lenses are, what filters before/after
   what); the same primer stays available behind the page-help
   button, crafting-page style.
2. **On Materials, lenses are only a filter.** The strip left the
   filter bar for the grid title row's right side (under the
   free-stock toggle), marked by an **aperture icon** (deliberately
   not a magnifier). With no lenses defined: a call-to-action link
   to the Lenses tab.
3. **The editor preview reuses the Materials layout** — row per
   material, column per quality tier — each stocked cell marked by
   a solid-colored aperture glyph in its corner (second round, same
   day: background tints drowned in the theme): green = fully
   exposed, red = hidden, amber = partially exposed (hover tells
   how much); legend in the preview header + help. Third round, same
   day: the preview splits into the Materials groups in the same
   order (muscle memory), and a "filtered quantities" switch (on by
   default) flips the numbers between what the lens exposes and the
   underlying free stock — the marks stay either way.
4. **Lens kinds baked into the model (00063)**: a lens specializes
   per the inventory nomenclature — `materials` / `commodities` /
   `items` — so a lens never mixes shelves (first build leaked
   crafted items and commodities into the preview). Only
   **materials lenses** are buildable for now; a materials lens
   sees exactly the Materials shelf (crafting families, gem items
   via the commodity bridge, minus q0 shop stock of shop-refined
   metals — the 023b gate).

## Out of scope for 021 (→ 022)

Orgs, memberships, invite codes, the `org_contributions` reconciler,
org wishlists, any server-side write of lens output, Trade surfacing
of leaked stock. Also deferred: per-location lens sharing, Realtime,
`include_in_transit` flag.
