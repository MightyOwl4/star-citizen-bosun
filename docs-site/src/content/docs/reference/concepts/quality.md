---
title: "Quality"
description: "The 0 to 1000 figure every material carries, and why Bosun never averages it."
sidebar:
  order: 1
---

Quality is the figure the game puts on every lot of material: a whole number from 0 to 1000. Bosun keeps it exactly as you entered or captured it.

## What it means

Two lots of the same material at different qualities are two different things. 12 SCU of Iron at 874 and 3 SCU of Iron at 612 are two rows in your ledger, and they stay two rows.

The tiers you see as columns are labels over the exact value, as the game grades it:

| Tier | Quality |
| --- | --- |
| T7 | 999 – 1000 |
| T6 | 950 – 998 |
| T5 | 900 – 949 |
| T4 | 800 – 899 |
| T3 | 700 – 799 |
| T2 | 600 – 699 |
| T1 | 400 – 599 |
| T0 | 0 – 399 |

The value is the truth; the tier is a label.

Two values are special:

- **0** is shop stock: material bought at a shop. It was never mined and is not a grade.
- **500** is what a shop-bought or looted item gives back when you dismantle it. A crafted item is different: dismantling it returns the exact qualities of the materials it was made from.

## Where you meet it

- In the [Materials](/reference/web/screens/materials/) table: one row per material, one column per tier from T7 down to T0. Hover a tier label for its range.
- When you add stock or log a trade: the quality field offers the values the game knows for that material. Where the game data lists none, you type any whole number from 0 to 1000.
- In the [Stash](/reference/concepts/stash/): a crafted piece shows the quality of each material that went into it.
- In lens rules, pledges and price estimates, which all work on exact quality.

## Rules that never bend

- Quality is never averaged, pooled or rounded across your lots.
- A price estimate answers for one exact quality. Where the market data is thin, Bosun marks it and does not smooth it.
- The UEX marketplace has its own quality brackets (0, 1–499, 500–599, 600–699, 700–799, 800–899, 900–949, 950–1000). They are used for prices only and are not the game's tiers.

## Related

- [Box states](/reference/concepts/box-states/)
- [Game build and channel](/reference/concepts/build-and-channel/)
- [Record what you hold](/guides/storage/record-what-you-hold/)
