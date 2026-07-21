# Feature 012 — Items · tasks

Dependency-ordered. No migration tasks — schema is already item-ready.

- [x] T1 `lib/itemBrackets.ts` — UEX bracket ladder + `bracketFor`;
      tests in `tests/lib/itemBrackets.test.ts`.
- [x] T2 `lib/craftConsumption.ts` — `planCraftConsumption` (exact- or
      null-quality draw, shortfall report); tests in
      `tests/lib/craftConsumption.test.ts`.
- [x] T3 `lib/api/items.ts` — items-context helpers: non-commodity item
      filter, `useRecordCraft` (decrements + output upsert +
      invalidate).
- [x] T4 Route `/items` + NavLink in `Layout.tsx` (after Materials).
- [x] T5 `pages/ItemsPage.tsx` + scss — bracketed table, expandable
      entries with edit/delete, FilterBar facets + search, empty state,
      header actions.
- [x] T6 `AddItemDialog` — manual/loot entry (picker, q default 500,
      count, location, reason hints).
- [x] T7 Craft button + `CraftDialog` on `CraftingDetailPage`
      (precise-only, consumption preview, tolerate shortfall).
- [x] T8 `TradeDialog` buy Items mode (+ `BuyLine` item variant); sell
      picker sectioned Materials / Items.
- [x] T9 `assessHoldings` excludes non-gem item rows (stage-2 comment);
      sanity-check TradeLogView item lines.
- [x] T10 Full web suite green; typecheck+build.
