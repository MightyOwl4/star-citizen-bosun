---
title: "Trade"
description: "Market prices, your trade log, your listings, your UEX watches."
sidebar:
  order: 13
---

Trade prices what you hold and keeps the record of what you bought and sold.

## What this screen is for

Two questions: what is my stock worth, at the kiosk and on the player market; and what have I traded. Recording a trade also updates your holdings.

## The parts of the screen

**Three tabs:** **Market**, **Log** and **UEX monitor**. On the right of the tab row: **Sell…** and **Buy…**.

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

### UEX monitor

Your watches over the newest listings on the UEX marketplace. A watch is a saved search; Bosun tells you when a new listing answers it.

- The line under the introduction shows your **tier**, how many watches it allows and how many you have. Hover it for what the next tier takes. It also says when UEX was last read, or **UEX is not answering**.
- **+ New watch** opens the form. It is greyed out when you have as many watches as your tier allows.
- **🔕 notify in this browser** switches on a browser notification for new finds. The browser asks its own permission question. It works while a Bosun tab is open on any page of the site, in front or in the background; with the notification on, a background tab keeps checking once a minute. A tab the browser has put to sleep to save memory does not check.

**The form**

- **Paste a UEX search link:** the link of a search on UEX's Marketplace page. Its search words, item, category, quality range, highest price, system and buy or sell are taken over. Other parts are named as not carried over. Links for services, rentals and swaps are refused.
- **Good:** a material or an item. **Words in the title:** every word must be in the listing's title. One of the two is needed; words alone need three letters.
- **Listings that:** **want to sell** or **want to buy**.
- **Category on UEX:** **any**, or one category from the tree on the left of UEX's Marketplace page. It narrows words like "iron" to the ore, the armour or the decoration. A listing filed under no category answers no category.
- **Quality from / to:** a quality limit leaves out listings that state no quality.
- **Price up to:** compared as the listing states it, in its own unit.
- **System:** **any**, Stanton, Pyro or Nyx.
- **Check:** how often the watch is checked: **every 15 min**, **every 30 min** (the default), **every 60 min**, or **immediate** at tier 3. One check gives one notification.
- **Name:** optional, up to 40 characters.

**A watch**

- Its name or what it looks for, its pace, and the time it has left. A watch runs 7 days.
- **Renew:** 7 days from now. **Pause:** stop watching; **Renew** starts it again.
- **Open in UEX ↗:** UEX's own search with the watch's filters, newest first.
- **Edit** keeps the time left. **Remove** deletes the watch and what it found.
- Under it, what it found in the last 48 hours, at most 200 listings: title, quality, price and unit, place, how long ago it was listed on UEX and how long ago Bosun found it. The two differ: UEX reviews a listing before showing it. The last found is on top. A watch finds only what is listed after it was made, or after it was renewed from a pause or a lapse. A listing opens on UEX. The seller is shown there, not in Bosun.

**Tiers**

| Tier | Watches | Immediate pace | What it takes |
|---|---|---|---|
| 1 | 3 | no | an account |
| 2 | 10 | no | an account 4 weeks old that holds something and changed in 2 of the last 4 weeks |
| 3 | 20 | yes | the desktop app in use on at least 2 days a week for 4 weeks running |

A tier, once reached, stays.

## What you can do here

- **Record a sale:** **Sell…**. Choose **kiosk**, **uex** or **discord**, the **Peer** for a player trade, the place the goods leave **From**, then the quantity and price per line. **Sell all** fills in everything at that place; **bundle** records one price for the lot.
- **Record a purchase:** **Buy…**. Choose where the goods go **Into**: **location**, **transit** or **new transit**; then a row per item with quality, quantity and the total paid.
- **Write a sell post:** **WTS…** opens **Discord sell post** with the visible stock as text to copy. Reserved stock is never included.

The **Trade** button on the Storage tabs opens the same dialog.

## Related guides

- [Log a trade](/guides/trade/log-a-trade/)
- [Read the market prices](/guides/trade/read-market-prices/)
- [Keep your UEX listings in step](/guides/trade/keep-uex-in-step/)
- [Watch UEX for goods](/guides/trade/watch-uex-for-goods/)
