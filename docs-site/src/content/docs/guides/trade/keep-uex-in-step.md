---
title: "Keep your UEX listings in step"
description: "Let Bosun update the stock of your listings on UEX."
sidebar:
  order: 3
---

A listing on the UEX marketplace can be fed by a line of one of your lenses. Bosun keeps the listing's in-stock number equal to what the lens releases, and marks it sold out when nothing is left. It never touches the title, the price or the description.

Every option named here is explained on the [UEX integration](/reference/web/settings/integrations-uex/) reference page.

## Before you start

You need:

- a UEX account with live sell listings. UEX requires an RSI-verified account for marketplace writes;
- a lens that exposes what you sell, see [Show part of your stock with a lens](/guides/sharing/show-stock-with-a-lens/).

Bosun creates no listings. You make them on UEX; Bosun only sets their stock.

## 1. Connect your UEX key

1. Open **Settings**, then **Integrations**, and next to **UEX marketplace** click **Set up ›**.
2. Paste your UEX secret key, the 40-character key from your UEX profile.
3. Click **Check and save**.

The key is checked once, stored encrypted and used only to set the stock of listings you tie. Treat it like a password: it also lets its holder delete your listings. **Forget key** on the same page removes it and stops every feed at once.

## 2. Tie a lens to your listings

1. On the same page, under **The UEX lens**, choose the lens. For gear, choose a stash lens in the second list.
2. Every live sell listing whose item and quality match a line the lens releases is now tied by itself, and untied when it goes.

To check or tie by hand, open the lens on **Storage → Lenses** and click **UEX listings…**. Each line shows the listing it feeds. For a line without one, paste the listing's URL or id and click **feed**, or pick from **my listings…**. **stop feeding** ends a tie.

On **Trade → Market**, select the UEX lens to get **Show listings** and **Update stock**, which pushes every tied listing's number now.

The stock follows the lens while Bosun is open in your browser.

## 3. Floors and minimums

All of these are on the UEX settings page:

- **only the stock at the listing's own location** counts what sits at the place named in the ad, not your stock everywhere.
- **Whole SCU** chooses how a fraction becomes UEX's whole number: **cut off** or **round**.
- **Minimum listing value** holds a listing at sold out while its stock times its UEX price is under the amount you set. It comes back by itself. Empty means no floor.

A single listing can carry its own minimum, in SCU, boxes or pieces, in the **UEX listings…** dialog. That one wins over the value floor.

## What next

- [Read the market prices](/guides/trade/read-market-prices/)
- [Log a trade](/guides/trade/log-a-trade/) when a listing sells, so your stock and the listing both drop.
