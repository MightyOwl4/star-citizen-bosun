---
title: "Fleet"
description: "Your ships, their loadouts and their share links."
sidebar:
  order: 10
---

Fleet lists the ships you own. Each ship has its own page with base stats, its components, and an optional public link.

## What this screen is for

Registering a ship gives your ship parts a home: a component you fit moves out of the [Stash](/reference/web/screens/stash/) and onto the ship, and stays linked to it. Hauling never needs a registered ship.

Bosun is not a loadout configurator. It records what is fitted; it does not work out payload-adjusted stats.

## The fleet page

![The Fleet page: the filter bar, edit mode, hide components, Import… and + Add ship above a grid of ship cards](../../../../../assets/screenshots/fleet.png)

- **+ Add ship** opens **Add ship**: pick the **Model**, and optionally a **Title**, which is only needed to tell two of the same hull apart. Only flyable hulls are listed.
- **Import…** opens **Import fleet**. It reads a StarJump FleetViewer export (from hangar.link, **Export**). The file is read in your browser and sent nowhere. You see what will be added, what is already in your fleet and what was not matched, then press **Add … ships**.
- **edit mode** lets you reorder the cards by dragging. While it is on, filters are reset and cards do not open.
- **hide components** shows the cards without their component pills.
- The filter bar has a search field, **Ship or title…**, and **all professions**.

![One ship card: the picture, model, maker and role, and rows of component pills with the quality of each fitted part](../../../../../assets/screenshots/fleet-card.png)

Each card shows the ship, its fitted components, and **also aboard** for other tracked items on it. A shared ship has a button that copies its link. Click a card to open the ship.

## A ship's page

![A ship's page with Base stats, Components and Weapons; parts from the Stash show their quality and crafted bonuses](../../../../../assets/screenshots/fleet-ship-page.png)

- **Base stats** on the left, **Components** on the right, grouped as Core, Navigation, Defence, Weapons, Utility and Other.
- Each changeable port has **Change…** and, when something is fitted, **Unequip**. A part the game does not let you swap is marked **fixed**.
- **Change…** offers three sources: **Stock** (restore the hull's default part), **Your stash** (items you hold that fit, with quality and place) and **Game library** (any part that fits, not tied to your stock).
![The Equip dialog: Stock, Your stash and Game library](../../../../../assets/screenshots/fleet-equip-dialog.png)

- **Unequip** asks where a part from your stash goes; the item moves to that place.
- **Add title** or **Edit title**, **Declare lost…** and **Remove ship**. **Declare lost…** writes off the parts aboard and keeps the hull. A ship cannot be removed while your parts are still aboard.
- **Load in SPViewer** opens the ship in SPViewer with its components and craft levels. It needs the optional [Bosun extension](/reference/extension/); without it, the button says what to install. A shared ship's page has the button too.
- The share button opens **Share this ship**: **Create public link**, **Copy**, **Update snapshot**, **Stop sharing**, **Share again**. Anyone with the link sees the model, title, base stats and loadout as they were when you shared, and nothing else from your account.

## Related guides

- [Your fleet and its loadouts](/guides/ships/fleet-and-loadouts/)
- [Share a ship](/guides/sharing/share-a-ship/)
