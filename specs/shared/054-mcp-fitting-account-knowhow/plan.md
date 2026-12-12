# 054 — plan

All in `mcp/`; no migration, no new data, no account.

- **`catalog.ts`** — two readers: `vehiclePorts(build, hull)` and
  `baseStats(build, cacheName, itemUuids)`. `item_stats` is ~70k rows
  a snapshot, so it is read per component type and cached under that
  name — never whole.
- **`fitting.ts`** — the three tools and their rules. Copies of the
  web's, named as copies at the top of the file: which ports count
  and what fits (`loadout.ts`), stat names / units / transforms
  (`productStats.ts`), which crafted property moves which stat and
  how slot deltas combine (`componentStats.ts`, `craftQuality.ts`).
- **No ranking in the server.** `fitting_candidates` sorts by one
  stat (default: the type's crafted primary) and says in the answer
  that the order is not a verdict. Crafted values come per requested
  quality (default q750 and q950), assuming every slot is fed that
  quality; a specific mix stays `craft_outcome`'s job.
- **`knowhow.ts`** — seven mechanics topics (upgrades, signatures,
  stealth, power, shields, armor, quantum) from `knowhow-draft.md`;
  the instructions gain the ship chain and the "ask what the ship is
  for" rule. Community-sourced statements say so in the text; tests
  pin the guard rails (no invented detection range, no armor
  thresholds, pips add, crafting moves no signature).
- **Known limits, v1:** weapon damage is not in the candidate list;
  bespoke per-hull components are not told apart from general ones;
  guns under a turret are listed as the game data orders them, not as
  a tree; no shop sources.
