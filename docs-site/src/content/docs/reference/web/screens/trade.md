---
title: "Trade"
description: "Market prices, your trade log, your listings."
sidebar:
  order: 13
---

Trade prices what you hold and keeps the record of what you bought and sold.

## What this screen is for

Two questions: what is my stock worth, at the kiosk and on the player market; and what have I traded. Recording a trade also updates your holdings.

## The parts of the screen

**Two tabs:** **Market** and **Log**. On the right of the tab row: **Sell…** and **Buy…**.

### Market

The same table as [Materials](/reference/web/screens/materials/), under the heading **Stock evaluation**. Each stocked cell carries two values: the kiosk price on the left and the UEX price on the right. The UEX value turns green when it clears your worth-the-trip bars, set in [Preferences](/reference/web/settings/preferences/). A ⚠ marks a price with thin evidence. The total of the visible stock is at the top right, beside **WTS…**.

![Trade, the Market tab: the Stock evaluation table, each stocked cell with its unit price and the value of what you hold, and the total at the top right](../../../../../assets/screenshots/trade-market.png)

Filters and switches:

- **q ≥** and **q ≤**: a [quality](/reference/concepts/quality/) range.
- **free stock only**: leave out what your wishlist reserved.
- **per unit**: show the market price per SCU (or per piece) in every cell, instead of the value of what you hold.
- **show unheld**: also list materials you hold none of.

Click a cell for everything Bosun knows about that price: **Kiosk avg**, the UEX figures, **Long-term** and **Evidence**.

The lens row shows your stock through a saved [lens](/reference/concepts/lens/). With your UEX lens selected, three more buttons appear: **Show listings**, **Update stock** and **UEX listings…**.

If no prices have been fetched yet, the page says so and shows quantities only.

### Log

Under **Trade log**: every trade with its date, where it was made (**commodity kiosk**, **UEX** or **Discord**), the other player if any, the goods and the total. Trades are grouped by patch, each with its balance.

![Trade, the Log tab with handles anonymized: trades grouped by patch, each with its date, channel, place, lines and amount; two sales are recorded as a set](../../../../../assets/screenshots/trade-log.png)

- Filters: **all channels**, **bought** / **sold**, **all locations**, **+ material or item…**, and a date range.
- **🕶 anonymize** hides trading partners' names, for screenshots.
- The figure at the right is your balance over all recorded trades.
- A line above the list offers trades your logbook saw that are not recorded yet.
- **Delete…** on a trade gives two choices: **Record only** removes the entry and leaves stock as it is; **+ roll back stock** also undoes its effect on your holdings, and is refused if that stock has since moved.

## What you can do here

- **Record a sale:** **Sell…**. Choose **kiosk**, **uex** or **discord**, the **Peer** for a player trade, the place the goods leave **From**, then the quantity and price per line. **Sell all** fills in everything at that place; **bundle** records one price for the lot.
- **Record a purchase:** **Buy…**. Choose where the goods go **Into**: **location**, **transit** or **new transit**; then a row per item with quality, quantity and the total paid.
- **Write a sell post:** **WTS…** opens **Discord sell post** with the visible stock as text to copy. Reserved stock is never included.

The **Trade** button on the Storage tabs opens the same dialog.

## Related guides

- [Log a trade](/guides/trade/log-a-trade/)
- [Read the market prices](/guides/trade/read-market-prices/)
- [Keep your UEX listings in step](/guides/trade/keep-uex-in-step/)
