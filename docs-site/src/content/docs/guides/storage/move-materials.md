---
title: "Move materials between places"
description: "Record a haul from one place to another."
sidebar:
  order: 5
---

Record a haul from one place to another.

## Before you start

In Bosun a move is a **transit**: cargo leaves one
[place](/reference/concepts/place/), is on the move for a while, and
arrives at another. While it is on the move it is not counted as held
anywhere.

You need holdings at the place you start from. A transit can carry
materials, Stash items and commodities together.

## 1. Start a transit

Press **⇄ Transfer** on the Materials, Stash or Commodities tab, or
**+ New transit** on the **Logistics** tab. The **New transit** dialog
opens.

1. Choose **personal storage** or **ship**. **Carrier** is free text:
   which ship, or who carries it.
2. Pick **From** and **To**.
3. The dialog lists what you hold at the origin. Type how much to load
   into a row's **load…** field, or click the row's stock number to load
   all of it. The **materials · stash · commodities** switch and the name
   filter narrow a long list; what you already loaded stays in view.
4. Where a holding's boxes are known, the box icon lets you load whole
   boxes.
5. Press **Start transit**.

![The New transit dialog with a carrier, From and To filled in and one stack loaded](../../../../assets/screenshots/new-transit-dialog.png)

The cargo is taken from your holdings at the origin at once. The
**Logistics** tab shows a count of transits on the move.

## 2. Arrive

When the cargo is unloaded in the game, open **Storage → Logistics**.
The transit is listed under **In transit** with its date, carrier,
route and cargo. Press **Complete**: the cargo is added to your holdings
at the destination.

![The Logistics tab: the transit under In transit, with Complete and Discard…](../../../../assets/screenshots/logistics-in-transit.png)

A transit always arrives where it was bound for. If you unloaded
somewhere else, complete it and start a second transit from there.

## 3. When something goes missing

If the cargo was lost on the way, press **Discard…** on the transit and
confirm. The cargo is not returned to your holdings. The transit is kept
under **History** on the same tab, marked **lost**; delivered ones are
marked **delivered**.

## What next

- A finished refinery order can go straight into a transit; see
  [Collect a refinery order](/guides/storage/collect-a-refinery-order/).
- The tab itself is explained in
  [Logistics](/reference/web/screens/logistics/).
- Sold the cargo instead of storing it? See
  [Log a trade](/guides/trade/log-a-trade/).
