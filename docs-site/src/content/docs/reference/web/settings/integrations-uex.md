---
title: "Integration: UEX"
description: "Your UEX key and what Bosun keeps in step there."
sidebar:
  order: 3
---

A listing of yours on the [UEX marketplace](https://uexcorp.space/marketplace) can be **fed** by a line of one of your lenses. Bosun keeps the listing's in-stock number equal to what the [lens](/reference/concepts/lens/) releases, and marks it sold out when nothing is left. Title, price and description are never touched.

## Where to find it

Account menu → **Settings** → **Integrations**. The row **UEX marketplace** shows **not connected**, your UEX user name, or **paused**, with **Set up ›** or **Manage ›**.

## Your key

Bosun needs your UEX **secret key**, the 40-character key from your UEX profile. Paste it and press **Check and save**. The key is checked once on paste, stored encrypted, and used only to set the stock of listings you tie. Treat it like a password: it also lets its holder delete your listings. To replace it, paste a new one.

The page then shows **Connected as** with your UEX user name and when the key was last checked. If UEX stops accepting the key, the connection shows **paused** with the reason.

The sections below appear once a key is saved.

## Each option

### The UEX lens

Two pickers, both empty by default:

- The first picks one materials lens. Every live sell listing whose item and quality match a line the lens releases is tied by itself, and untied when the line goes. Default: **no UEX lens — nothing is fed**.
- The second picks one stash lens, for listings of crafted and looted items, in whole pieces. Default: **no UEX stash lens — no gear listing is fed**. A listing for a whole set is tied by hand to one of its pieces.

Below them is the checkbox **only the stock at the listing's own location**, **on** by default. A listing then counts only the stock at the place named in the ad. A place Bosun does not know gets the whole release.

### Whole SCU

Bosun holds fractions; UEX shows whole SCU. **cut off** (the default) turns 7.4 SCU into 7, so a listing never promises more than you hold. **round** turns 7.6 SCU into 8.

### Minimum listing value

An amount in aUEC, empty by default (no floor). A fed listing whose number times its own UEX price falls under this is held at sold out, and comes back by itself once the stock clears the bar. You can type `1M` or `500k`. A listing can carry its own minimum under **UEX listings…**; that one wins.

### Forget the key

**Forget key**, then **Yes, forget it**. Every feed stops at once and both UEX lenses are unset. The ties stay, paused, until you paste a key and choose a lens again.

## Items you can craft

A wish on the [Wishlist](/reference/web/screens/wishlist/) can be marked as made for UEX with its **UEX** switch. For such a wish, Bosun adds the items you can craft to the number it sends for the listing:

- **what is added:** the whole items the wish's own reserved materials cover, never more than the wish still asks for. Nothing is added while you do not own the blueprint. Where the materials are does not matter.
- **which listing:** the one fed by that item at exactly the quality the craft would come out at. A listing of another quality gets nothing. Bosun ties such a listing by itself on the UEX stash lens, even with no finished item in the Stash yet.
- **a set:** complete sets count, and they are added to the listing fed by the Stash set that lists the same pieces at those qualities. Without such a Stash set nothing is added; a set craft makes one.
- **the minimums** (the value floor and a listing's own) judge the whole number, stock plus craftable.

The switch is off for every wish until you turn it on. With it on, a buyer on UEX can see stock you have not crafted yet.

## Related guides

- [Keep your UEX listings in step](/guides/trade/keep-uex-in-step/)
- [Show part of your stock with a lens](/guides/sharing/show-stock-with-a-lens/)
