---
title: "Record what you hold"
description: "Put your materials into Bosun by hand, one by one or many at once."
sidebar:
  order: 1
---

Put your materials into Bosun by hand, one by one or many at once.

## Before you start

You need to be signed in on the website. Have the game's inventory open
beside it: for every material you need its name, its
[quality](/reference/concepts/quality/), how much there is, and the
[place](/reference/concepts/place/) where it sits.

Quality is never optional. Bosun does not record a material without
one.

## 1. Open the Add dialog

Go to **Storage**, tab **Materials**, and press **+ Add**. The
**Add materials** dialog opens.

Pick the **Location** first. One dialog adds to one place; for a second
place, open the dialog again.

## 2. Fill the rows

Each row is one material at one quality:

1. Type the name into **Resource…** and pick it from the list.
2. Choose the quality from **q…**. The list holds the qualities the game
   allows for that material. A few materials have no such list; they
   take a number from 0 to 1000 instead.
3. Type the quantity.

The **SCU / cSCU** switch in the dialog's header sets the unit for all
rows. Which one it starts on is a choice in
[Preferences](/reference/web/settings/preferences/). Gems and other
hand-gathered materials are counted in pieces, and their field says
**pcs**.

![The Add materials dialog: the location, the SCU / cSCU switch, and one row filled with a material, its quality and quantity](../../../../assets/screenshots/add-materials-dialog.png)

The dialog starts with five rows and adds another as you fill the last
one. Rows you leave untouched are ignored. When no row is incomplete,
press **Add N holdings**.

If you already hold the same material at the same quality in that place,
the new quantity is added to it.

## 3. Fix a mistake

In the Materials table, press the pencil at the end of a row (**edit
holdings**). Every holding of that material is one line, with its place.
Change the quantity or the quality and press **Save**, or **Save all**
for several lines. The bin deletes a holding after a confirmation.

![Edit holdings for one material: a line per place and quality, each with its boxes, and Save all](../../../../assets/screenshots/materials-edit-holdings.png)

Moving a holding to another place is not an edit; see
[Move materials between places](/guides/storage/move-materials/).

![The Materials table: one row per material, one column per quality tier, totals on the right](../../../../assets/screenshots/materials-table.png)

## What next

- Every column and switch of the table is explained in
  [Materials](/reference/web/screens/materials/).
- Items go into the Stash and trade goods into Commodities: see
  [Register items you crafted before](/guides/crafting/register-earlier-crafts/)
  and [Keep track of commodities](/guides/storage/commodities/).
- With the desktop app you can
  [scan a refinery screen](/guides/storage/scan-a-refinery-screen/) or
  [scan your boxes](/guides/storage/scan-your-boxes/) instead of typing.
