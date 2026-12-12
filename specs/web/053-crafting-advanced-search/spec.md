# 053 — Crafting advanced search: start from the material, not the item

**Status**: implemented 2026-12-12 (dev), awaiting acceptance · **Scope**: web
only, no migration expected · builds on 004 crafting library, 026 stat
priorities, 021 lenses, 043 free stock.

## Why

The Crafting library answers "I want a cooler for my Zeus": name, type,
size, and the list narrows to something you already had in mind.

It does not answer the opposite question, the one a trader or a miner
asks: **"what is this material good for?"** The case that started this:
an offer of 976 SCU of Borase. Is it worth having? The data says Borase
sits in 83 recipes, in 73 of them it only moves Integrity, and in ten
coolers it is the pump impeller and moves Coolant Rating — the stat a
cooler is bought for. That answer took a hand-written query. The page's
single material dropdown can only say "83 recipes".

Same gap, one step further: **"what can I craft with what I have?"**

## Ubiquitous language

- **Advanced search** — the extra form on the Crafting library. Not a
  new page, not a new noun for the library itself.
- **Use** — one appearance of a material in a recipe: this material, in
  this slot, moving these properties, at this rank. Borase has 83 uses.
- **Rank** — primary / secondary / tertiary, exactly 026's curated tiers
  for the output's type (the chevrons). No second ranking is invented.
- **Material source** — where the searched materials come from: picked
  by hand, my Materials, or one of my lenses.

## What the user gets

1. **A button on the filter bar** ("Advanced", next to Clear) rolls a
   form down under the bar. Closed by default. Open/closed and every
   field live in the URL, like the rest of the filters, so a search can
   be bookmarked and survives a visit to a recipe and back.
2. **The simple material dropdown steps aside** while the form is open:
   it stays in place but disabled, reading "see advanced". Its value, if
   one was set, moves into the form as the first picked material.
3. **Material source**, one of:
   - **Picked** — a multi-material selector, the same control as a lens
     rule's subject (search box + chips). Available signed out.
   - **My Materials** — everything I hold that is free to use (the 043
     free-stock answer: wishlist reservations and locks are respected).
   - **A lens** — what one of my Materials lenses exposes.
4. **Rank filter** — restrict to uses where the material moves a
   primary stat, a secondary one, or any (default any).
5. **Property filter** — include and exclude by property name. "Not
   Integrity" hides uses whose only effect is Integrity; "Power Pips"
   shows only uses that move pips. The offered properties follow the
   standard filters above: with type = Cooler only cooler properties
   are offered.
6. **Results are the same table**, with two changes while the form is
   active: the ingredient cells that matched are highlighted, and rows
   sort best rank first (a primary use above an Integrity use).
7. **A use summary above the table** — the Borase answer at a glance,
   per searched material: recipes in total, then a count per property
   with its rank mark, e.g. "Borase — 83 recipes · 10 Coolant Rating
   (primary) · 73 Integrity". Each count is a drill-down: it narrows
   the search to THAT material moving THAT stat (decided 2026-12-12 —
   a count that only toggled the stat cleared the selection when the
   stat was already picked). The material's name narrows to the
   material alone and, once narrowed, releases it again. The narrowing
   stays inside the source, so coverage keeps counting from the stock. With a stock source the summary lists the
   materials that have uses under the current filters, most recipes
   first, and folds after the first few.
8. **Coverage, for a stock source** (My Materials or a lens): every
   row carries a mark of how many of its slots the source can fill
   ("3/4"). A **Fully covered** toggle keeps only the recipes the
   source can craft outright, and those rows say how many crafts the
   stock allows ("up to ~12").

## Rules

- A row matches when **at least one** slot accepts **at least one** of
  the source's materials (any option of the slot, not just the first
  one shown) and that use passes the rank and property filters.
- Rank and property filters judge the **matched use**, not the recipe:
  a cooler whose shell is Borase does not count as a Coolant Rating use
  of Borase just because its other slots move Coolant Rating.
- A slot moving several properties takes its best rank.
- Exclude wins over include.
- The standard filters (name, type, subtype, class, grade, size, owned,
  favorites) keep working and combine with the form (AND).
- Item-kind ingredients (gems and the like) are searchable the same way
  as SCU materials.
- Both crafting pages are open to visitors (decided 2026-12-12: they
  are game data, and the calculator is the best thing Bosun has to
  show). A visitor searches in "Picked" only and uses the recipe
  calculator freely; stock sources, held quantities, owned / favourite
  marks, presets, wishlist and crafting from stock need a session — on
  a recipe's page a sign-in panel stands where the presets would be.

## Out of scope (v1)

- Quality-aware answers ("with my q620 Borase this cooler lands at
  +3%"). The workbench already does this per recipe.
- Buying advice or price verdicts. The page shows what a material is
  for; whether 13 per SCU is cheap stays the reader's call.
- Other people's stock (a shared lens link as the source).
- Saved searches beyond the URL.

## Decisions (2026-12-12)

Proposed in the draft and carried when the user asked to narrow the
spec down; any of them can still be overturned before implementation.

1. **A stock source fills the material list.** A recipe matches when it
   takes at least one thing the source holds — the same rule as Picked.
   "Fully covered" is a toggle on top, and the coverage mark is on
   every row.
2. **Covered rows show a craft count**, "up to ~N". A slot is covered
   when one of its options is in the source at the slot's quantity and
   at or above the option's minimum quality. The count is an upper
   estimate, not a reservation: it shares one material fairly across
   the slots that use it but does not search every combination of
   alternative options.
3. **Materials lenses only.** Commodities and stash lenses are not
   offered as a source.
4. **The simple dropdown is disabled, not hidden**, while the form is
   open, and its value is carried into the form.
