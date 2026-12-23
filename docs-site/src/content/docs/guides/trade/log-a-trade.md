---
title: "Log a trade"
description: "Record what you sold or bought, and with whom."
sidebar:
  order: 2
---

A trade you record changes your stock and lands in your trade log. The [Trade](/reference/web/screens/trade/) reference page explains every field of the form.

## Before you start

To sell, the goods must be in Bosun: at a location, or as cargo of a transit. See [Record what you hold](/guides/storage/record-what-you-hold/).

## 1. Add a trade

Open **Trade** and click **Sell…** or **Buy…**. The **Trade** button on the Storage pages opens the same form.

At the top, choose where the deal happened: **kiosk**, **uex** or **discord**. For the last two you can note the other side's handle in **Peer**. It is optional.

**To sell**

1. Under **From**, choose **location** or **transit** and pick it.
2. On each row you sold from, enter the quantity and the price. At a kiosk the price is per SCU; elsewhere it is the total for the line.
3. **Sell all** fills every row. **bundle** is for one price for the whole lot: leave the lines unpriced and enter the bundle total.
4. Click **Sell N lines**.

**To buy**

1. Under **Into**, choose **location**, **transit** or **new transit**.
2. Choose **materials**, **stash** or **commodities**, then fill a row: what you bought, its quality, the quantity and the total in aUEC. Kiosk stock is always quality 0.
3. Click **Buy N lines**.

### From your logbook

With the logbook on, Bosun notices commodity trades and aUEC moving between you and another player. They wait as **pending** in the header and on the **Log** tab. Click **Record…** to open the form with what is known filled in. Nothing is recorded until you save it. **Dismiss**, or **Not a trade** for a transfer, puts one aside.

![The Sell form opened from a logbook suggestion, with the sale's details filled in](../../../../assets/screenshots/trade-from-logbook.png)

A filled-in quality is a suggestion: change it if you sold another. If the goods are not in Materials, **Record without drawing stock** saves the sale alone.

## 2. What it does to your stock

- A sale takes the quantity out of the holding or the transit's cargo you sold from.
- A purchase adds the goods where you said they landed.
- Both appear on **Trade → Log**, with the running balance of everything you traded through Bosun.

![Trade, the Log tab with handles anonymized: trades grouped by patch, each with its date, channel, place, lines and amount; two sales are recorded as a set](../../../../assets/screenshots/trade-log.png)

To remove a trade, click **Delete…** on its row. **Record only** removes the entry and leaves your stock as it is. **+ roll back stock** also undoes the stock change, and refuses if that stock has moved since.

**anonymize** on the Log tab hides your trading partners' handles for screenshots.

## What next

- [Read the market prices](/guides/trade/read-market-prices/) before you set a price.
- [Read your logbook](/guides/logbook/read-your-logbook/): its Top earners tab adds up your trade log.
