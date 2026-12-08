# 050 — plan

The engine (`lib/lensExposure.ts`) is already shelf-agnostic: it takes
free-stock rows, rules, a subject bridge and a category map. 050 is
mostly a second set of **inputs** and **renderers**, plus making every
existing consumer ask "which kind?" before it runs a lens.

## The one hazard

`useLenses()` returns every personal lens. Nine consumers run them
over MATERIALS stock today. The moment a stash lens exists, each of
them must take only its own kind — an "expose everything" stash lens
run over the materials shelf would leak ore into an org or a UEX
listing. Part A therefore starts by splitting the read:
`lensesOfKind(data, kind)`, and every consumer names its kind.

## Part A — stash lenses (web, one migration)

**Migration 00097** (`stash_lens_categories`)
- `lens_rules.subject_category`: the check `in ('mineral','hand')`
  becomes `in ('mineral','hand') or subject_category like 'item:%'`
  (≤ 120 chars). Nothing else — `lenses.kind` has allowed `items`
  since 00063.

**lib/stashLens.ts** (new, pure, tested)
- `stashTypeOf(item, bp)` → `{type, subtype}` — moved out of
  `aggregateStash` so the Stash facets and lens categories cannot
  drift.
- `stashLensStock(holdings, mounted, items)` → `FreeStockRow[]`:
  item holdings minus gem twins, quantity minus the units a fleet
  port or the worn loadout holds (`linksByHolding` over fleet + worn
  rows — never stowed kits, 046), unit `count`, no boxes.
- `itemCategoryMap(items, blueprints)` → item uuid →
  `item:<type>/<subtype>`.
- `stashLines(exposure, stashRows)` → the exposed lines joined to
  their Stash row (name, type, prime stat, ingredient stats).

**lib/lensExposure.ts** — one change: a category rule matches a
subject whose category equals it **or sits under it**
(`item:Armor` matches `item:Armor/Helmet`). Material families have no
`/`, so every existing lens evaluates byte-identically (test).

**lib/api/lenses.ts**
- `useCreateLens({kind})`; `MAX_LENSES` is per kind.
- `useLensExposure(rules, versionId, kind)` picks the stock, the
  bridge (none for items) and the category map by kind.
- `useStashLensInputs(versionId)` — the one hook that gathers
  holdings, items, blueprints, fleet + worn links for every stash
  consumer (page, share sync, UEX sync, org sync).

**Pages**
- `LensesPage`: list shows the shelf per lens; two create buttons;
  the editor's subject picker and category list come from the kind;
  quantities are pieces; the preview is `StashLensPreview` (new
  component: the Stash table lit by the lens — held, exposed, mark,
  click → the same decision chain) instead of the tier grid.
- `StashPage`: the aperture view-through (filter to what a lens
  exposes), as Materials has.
- WTS text for a stash lens: `name qNNN ×N — stat` lines.
- Kind filters on: MaterialsPage, TradePage, IntegrationUexPage,
  OrgPage attach picker, LensShareSync, OrgContributionSync,
  UexFeedSync, useUexWanted.

## Part B — sharing (web only)

`shared_lens()` returns `payload || {…}`, so new payload keys ride
through with no migration.

- Payload gains `kind: 'items'` and per row `stats`
  (`{prime: {name, pct} | null, lines: [{name, pct}]}`) — crafted
  stats as text, **no slot qualities** (decision 4).
- `rowsPayload` / `samePayload` learn the shape (field-by-field, the
  0.8.2 lesson).
- `LensShareSync` computes per the share's lens kind.
- `SharedLensPage`: a stash layout when `kind === 'items'` — item,
  type, quality, count, stats; filter; row permalink (`?item=&q=`);
  Copy as chat text. No boxes switch for a stash lens.

## Part C — UEX (web only)

`uex_feeds` is keyed (lens, subject, quality, unit) and the relay
pushes a number: nothing to migrate, nothing to redeploy.

- Preference `uexStashLensId` (settings record), chosen on Settings →
  Integrations → UEX next to the materials lens.
- `UexFeedSync` / `useUexWanted`: lines for a stash lens come from
  the stash exposure; measure is always pieces; no place split by box
  (the location chain still applies by holding).
- Matching: by UEX item id when the price sync knows the item, else
  the item's name inside the listing title (existing fallback).
- `UexFeedsDialog` on the Lenses page for the stash UEX lens. A hand
  tie whose listing names another item is **allowed with a note**
  (decision 6), where a materials tie is refused.

## Part D — organisations (migration + web)

**Migration 00098** (`org_stash`)
- `org_members.stash_lens_id` (FK to the member's own lens, kind
  `items`); `attach_lens` checks the lens kind and fills the matching
  column; `detach_lens(org, kind)`.
- Contributor = either lens attached: draft threshold, the
  contributed-to cap (3) and the contributing-members cap (20) read
  `lens_id is not null or stash_lens_id is not null`.
- `org_contributions`: `shelf text not null default 'materials'`
  check in (`materials`,`items`), `stats jsonb` (≤ 2 KB, items only).
  The detach trigger deletes that shelf's rows only.
- Org lenses: `lenses.kind` already rides org rows; the org-lens cap
  (5) becomes per kind.
- Explicit Data API grants for anything new (least-privilege rule).

**Web**
- `OrgContributionSync`: a second drain over the stash stock for
  memberships with a stash lens, in the same org order; rows carry
  `shelf: 'items'` and `stats`. The diff compares stats too.
- Org page: a **Stash** section (pooled rows by item × quality with
  stats, member filter, per-member freshness) next to Materials.
- Attach UI: one picker per shelf on the member's own row.
- `OrgLenses` / `OrgLensShareSync`: kind-aware — an org stash lens
  runs over the org's `items` contributions and shares through the
  stash layout of part B.

## Tests

Pure: `stashLens.test.ts` (stock, mounted units, categories),
`lensExposure` category-prefix case, payload equality with stats,
contribution diff with shelf + stats. Pages: Lenses (stash kind),
SharedLensPage (stash layout), Stash view-through. SQL:
`tools/data-sync/tests` for 00097/00098 (attach by kind, draft
counting, detach deletes one shelf).

## Release

One web release (decision 5). 00097 and 00098 are additive and safe
ahead of the web deploy; they go to dev when written and to prod
through the release workflow.
