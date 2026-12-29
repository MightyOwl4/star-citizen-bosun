---
title: "Your fleet and its loadouts"
description: "Add your ships and what is fitted to them."
sidebar:
  order: 1
---

Register the ships you own so your components have a home. Every screen and button named here is explained on the [Fleet](/reference/web/screens/fleet/) reference page.

## Before you start

Sign in and open **Fleet** in the top menu. Only flyable hulls can be added; concept ships are not in the list. Hauling never needs a registered ship: the fleet is for equipment.

## 1. Add a ship

1. Click **+ Add ship**.
2. Type in **Model** and pick the hull.
3. Leave **Title** empty unless you own two of the same hull and want to tell them apart.
4. Click **Add ship**.

Owning the same ship twice is fine: add it twice.

![The Fleet page: one card per ship, with its picture, maker and role, and a pill for every component](../../../../assets/screenshots/fleet.png)

## 2. Import your fleet

If you keep your fleet on hangar.link, you can bring it over in one go.

1. On hangar.link, open your fleet and use **Export**. It saves `STARJUMP_FleetViewer.json`.
2. In Bosun, click **Import…** and then **Choose file…**.
3. Read the preview: **Will add**, **Already in your fleet** and **Not imported**, with the reason for each ship left out.
4. Click **Add N ships**.

The file is read in your browser and never uploaded. Only the ships it names are added.

## 3. Change a component

1. Click a ship card to open the ship's page. **Base stats** are on the left, **Components** on the right.
2. Click **Change…** on a port. A port marked **fixed** cannot be swapped in the game either.
![A ship's page: the picture, Base stats on the left, Components and Weapons on the right with Change… and Unequip on every port](../../../../assets/screenshots/fleet-ship-page.png)

3. Pick the part:
   - **Stock** puts the hull's default part back.
   - **Your stash** lists the parts you hold that fit. Picking one moves that unit aboard and links it to the port. See [Stash](/reference/concepts/stash/).
   - **Game library** fits any part from the game data as a loose part. Nothing in your Stash changes.
![The Equip dialog for a power plant port: Stock, Your stash and the Game library with a search field](../../../../assets/screenshots/fleet-equip-dialog.png)

4. To take a part off, click **Unequip**. A part from your Stash asks where it goes; a loose part is only cleared.

If a Stash part is already on the port, another Stash pick swaps the two: the old part lands where the new one came from. For a stock or library pick, unequip the old part first.

Bosun shows the hull's base stats only. It is not a loadout calculator. **Load in SPViewer** on the ship's page opens the ship in one, with every component and craft level in place; it needs the optional [Bosun extension](/reference/extension/).

## What next

- **Edit title**, **Remove ship** and **Declare lost…** are on the ship's page. A ship with Stash parts aboard cannot be removed until they are unequipped.
- With more than one ship, switch on **edit mode** on the Fleet page and drag the cards into your order.
- [Share a ship](/guides/sharing/share-a-ship/) with a public link.
- Track armour and weapons in [your locker](/guides/ships/locker/).
