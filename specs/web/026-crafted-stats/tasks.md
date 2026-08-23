# 026 — Crafted stats: tasks

- [x] T01 `shared/vocab/crafting-stat-priorities.json` + `lib/statPriority.ts` (tierOf,
      primaryKeys, orderByTier, headlineKey) + tests.
- [x] T02 `lib/componentStats.ts` (COMPONENT_STAT_MAP from the hosted census,
      componentStatLines, craftedText) + tests (FR-66 shape, ranges, goodDown,
      delta-only armor).
- [x] T03 CraftingDetailPage: shared StatTable with TierMark, ComponentStats panel
      + legend gate, tier-ordered slot rows, preset headline = primary stat;
      WeaponStats lines tagged with keys/tiers.
- [x] T04 slotMeta headline via priorities (stash + wishlist pass the output type).
- [x] T05 tsc + lib suite green (216). User smoke: FR-66, a mining laser, a QD,
      a torso armor.
