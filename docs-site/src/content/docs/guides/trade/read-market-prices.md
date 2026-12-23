---
title: "Read the market prices"
description: "What a material sells for between players, by quality."
sidebar:
  order: 1
---

The Market view prices what you hold: at the kiosk, and between players on the UEX marketplace. It is laid out like the Materials table. The [Trade](/reference/web/screens/trade/) reference page explains every switch.

## Before you start

Record your stock first; see [Record what you hold](/guides/storage/record-what-you-hold/). Prices come from Bosun's regular price sync. Until it has run, the page says "No price data synced yet" and shows quantities only.

## 1. Find a material

1. Open **Trade**. The **Market** tab is the first one.
2. Find the material's row and the column of its tier, T7 to T0.
3. Narrow the table with **q ≥** and **q ≤**.

![Trade, the Market tab: the Stock evaluation table, each stocked cell with its unit price and the value of what you hold, and the total at the top right](../../../../assets/screenshots/trade-market.png)

The switches above the table change what you see:

- **free stock only** leaves out what your wishlist has reserved.
- **per unit** shows the market price per SCU, or per piece, in every cell instead of totals for your stock.
- **show unheld**, with per unit on, also lists materials you hold none of.

You can also look at your stock through a saved lens: pick it at the end of the filter row.

## 2. Read the estimate

Each priced cell carries two totals for what you hold there: the kiosk's on the left, the UEX marketplace's on the right. The UEX figure turns bold green when it beats the kiosk by enough to be worth the trip. You set what "enough" means in Settings, see [Preferences](/reference/web/settings/preferences/).

Click a cell for the full card:

- **Kiosk avg** is the commodity terminal average. Kiosks do not pay for [quality](/reference/concepts/quality/).
- **UEX q…** is Bosun's own estimate for that exact quality, worked out from cleaned listings. Hover it to see which period it covers.
- **Kiosk payout** and **UEX payout** are what your quantity would fetch at each.
- **Long-term** is the benchmark across patches.
- **Evidence** counts the listings behind the estimate.

UEX prices are asking prices, not settled deals. The payout is what you would get if they held.

The figure at the end of a row is the value of that material's stock at the best available price.

## 3. Thin data and what the warning means

A **⚠** marks a price with little behind it: few listings, or stale data. Bosun shows the price anyway and never fills the gap from other qualities.

- On the card, **Evidence** reads "flagged" and gives the reason.
- At the end of a row, ⚠ means the stock value includes at least one such price.

A cell can be green and carry a warning at once: it looks profitable, on thin evidence. Check the listings on UEX before you fly.

## What next

- **WTS…** above the table writes a Discord sell post from the stock you see.
- [Log a trade](/guides/trade/log-a-trade/) once you have sold.
- [Keep your UEX listings in step](/guides/trade/keep-uex-in-step/)
