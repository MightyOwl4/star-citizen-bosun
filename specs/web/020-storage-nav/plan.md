# 020 — Plan

1. Shared `components/TabStrip` (tabs {to,label,badge?}, action slot) —
   the strip SCSS lifted from MaterialsPage (mixins tab-bar/tab/
   tab-active + badge + action). Storage adopts it; Trade/Settings keep
   their inline copies for now.
2. `StorageIcon` (the stacked-stores shape, ex-CrateIcon) in Icons.tsx;
   PickaxeIcon + ChestIcon retire with the old nav entries.
3. `pages/StorageTabs.tsx` — the 4-tab config + the Logistics in-transit
   badge (owns useTransits; TanStack dedupes across tabs).
4. Thin containers: `pages/LogisticsPage.tsx` and
   `pages/RefinementPage.tsx` fetch exactly what their views need
   (LogisticsView and RefinementLogView stay props-driven).
5. App.tsx: explicit `/storage/*` routes (each RequireAuth), default
   redirect to materials, permanent redirect block for /materials/*,
   /stash, /inventory.
6. MaterialsPage slims to the materials tab only (tab dispatch, branches,
   local MaterialsTabs, dead imports and SCSS removed).
7. StashPage renders StorageTabs with its + Add loot in the strip's
   action slot; strip visible during loading; URL facets unchanged.
8. Layout nav + HomePage cards: Materials + Stash → one Storage entry.
9. robots.txt gains /storage; changelog section in pending 0.4.7;
   HomePage test rewritten; new TabStrip test; copy sweep (SettingsPage,
   preferences.ts, App.tsx comments).
