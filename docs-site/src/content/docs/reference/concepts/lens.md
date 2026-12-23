---
title: "Lens"
description: "A named, outbound filter over your own stock."
sidebar:
  order: 5
---

A lens is a saved set of rules that decides which part of your own stock may be shown outside your account. In Bosun the word means only this.

## What it means

A lens looks at your free stock and lets some of it through. Whatever shows your stock to others works through a lens: a sell post, a share link, UEX listings, an organisation.

![The Lenses tab with no lenses yet, and its explanation of how a lens works](../../../../assets/screenshots/lenses-empty.png)

A lens sees your stock in this order:

1. **Wishlist first.** Amounts your crafting plans reserved never reach any lens.
2. **"keep" rules** run next. Each holds its quantity back for you, best quality first.
3. **The chain.** "expose", "hide" and "cap" rules apply from top to bottom. Expose lets matching stock out, best quality first, up to its budget. Hide pulls it back. Cap sets a ceiling on how much of the matching stock may leave. The chain runs to the end, and what stands then is what the lens exposes. A rule marked **break** ends the chain early for the stock it matches.

![A lens with five rules and its Preview: every cell of free stock marked exposed, hidden or partial, and the amounts kept for you listed underneath](../../../../assets/screenshots/lens-example.png)

A lens belongs to one shelf. A materials lens never touches your gear. A stash lens runs the same rules over the [Stash](/reference/concepts/stash/), in whole pieces.

## Where you meet it

- **Storage → Lenses**: make, order and edit lenses, with a preview of what each exposes. See the [Lenses screen](/reference/web/screens/lenses/).
- **On the Materials and Stash tabs**: view your own stock through a saved lens.
- **Sell post…** and **UEX listings…** on a lens.
- **+ Share…** on a lens: a share link. A link is live (it follows your stock) or a frozen snapshot, and can be one-off (it burns after the first open by someone else).
- **In an organisation**: the lens you attach decides what the organisation sees of yours.

You can have up to 5 materials lenses and 5 stash lenses, 30 rules in a lens, and 10 share links per lens.

## Rules that never bend

- A new lens exposes nothing until an expose rule opens it.
- A lens by itself shows nothing to anyone. It takes a share link, a UEX listing or an attachment to an organisation.
- Lenses never interact. Each is its own window onto the same shelf.
- A lens only filters. It never moves or changes your stock.
- An open [pledge](/reference/concepts/pledge/) outranks a lens: stock you pledged is not exposed.

## Related

- [Show stock with a lens](/guides/sharing/show-stock-with-a-lens/)
- [Contribution](/reference/concepts/contribution/)
- [Keep UEX in step](/guides/trade/keep-uex-in-step/)
