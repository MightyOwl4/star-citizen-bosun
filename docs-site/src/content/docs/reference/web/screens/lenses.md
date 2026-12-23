---
title: "Lenses"
description: "Your lenses and who sees them."
sidebar:
  order: 7
---

Lenses is the last tab of **Storage**. Here you make and edit your lenses, and manage the share links, sell posts and UEX listings that work from them. For the idea itself, see [lens](/reference/concepts/lens/).

![The Lenses tab with no lenses yet, showing the built-in explanation of how a lens works](../../../../../assets/screenshots/lenses-empty.png)

## What this screen is for

A lens is a saved selection over your own stock. A new lens exposes nothing until an **expose** rule opens it. Amounts your wishlist has reserved never reach any lens.

A lens belongs to one shelf: a materials lens works over Materials, a stash lens over the Stash, in whole pieces that are not mounted or worn. You can have up to five lenses of each kind.

## The parts of the screen

**The lens list.** On the left, your lenses with move up and move down arrows, and **+ Materials lens** and **+ Stash lens**. Stash lenses carry a **stash** tag.

**Shares.** Under the list, the share links of the selected lens, each with a copy button, and **+ Share…**. A lens can have up to ten links.

**The rule editor.** The lens name and its rules, up to 30. Add a rule with one of four buttons:

- **expose** lets matching stock out, best quality first, up to its quantity.
- **hide** pulls matching exposed stock back.
- **keep** holds a quantity back for you. Keep rules run before the others.
- **cap** sets the most that may leave of the matching stock.

Each rule has a subject (everything, a category, or up to five named materials or items), **q ≥** and **q ≤**, a quantity, and **break**. A rule marked **break** decides the stock it matches; rules below never touch it. Rules read top to bottom; reorder them with the arrows.

**The preview.** Your free stock, each cell marked **exposed**, **hidden** or **partial**. The **filtered quantities** switch shows the quantities the lens exposes instead of your free stock. Click a stocked cell to see what every rule did to it, step by step.

![A lens with five rules and its Preview: every cell of free stock marked exposed, hidden or partial, and the amounts kept for you listed underneath](../../../../../assets/screenshots/lens-example.png)

![The decision chain of one cell: everything was exposed, then a keep rule held 1 SCU back](../../../../../assets/screenshots/lens-chain-keep.png)

![The decision chain of another cell: exposed, pulled back by a hide rule, and let out again by a later expose rule](../../../../../assets/screenshots/lens-chain-hide-expose.png)

**The bottom row.** **Sell post…**, **UEX listings…** and **Save lens**.

## What you can do here

- **Save:** rule changes apply after **Save lens**. Sharing is off while there are unsaved changes.
- **Share a link:** **+ Share…** opens **New share link**: a name, a note to visitors, and the options **live — follows your stock (off: frozen snapshot)**, **one-off — burns after the first outside open**, and for materials lenses **boxes on the page**. The page names you by your [handle](/reference/concepts/handle/). **Create link**, then **Copy**. A frozen link has **Refresh snapshot now**.
- **Post to Discord:** **Sell post…** opens **Discord sell post** with text ready to copy.
- **Feed UEX:** **UEX listings…** ties your UEX listings to what the lens releases. See [Integration: UEX](/reference/web/settings/integrations-uex/).
- **Delete a lens:** the delete button, then **delete for sure**.

## Related guides

- [Show part of your stock with a lens](/guides/sharing/show-stock-with-a-lens/)
- [Keep your UEX listings in step](/guides/trade/keep-uex-in-step/)
- [Pool stock in an organisation](/guides/sharing/pool-stock-in-an-organisation/)
