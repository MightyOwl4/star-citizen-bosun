---
title: "The Bosun extension"
description: "A small, optional browser extension that hands a ship from Bosun to another site. What it does, how to install it, and how to remove it."
---

The Bosun extension is a small, optional add-on for your web browser. It does one job so far: **Load in SPViewer**, which opens a ship from Bosun in [SPViewer](https://www.spviewer.eu) with every component and craft level already in place.

It is not the [desktop app](/guides/setup/install-the-desktop-app/), and Bosun works without it. A website cannot put anything into another website; a browser extension can, in your own browser and with your leave. That is all it is for.

## What it does, all of it

- **On Bosun's own site**, always: it tells the page that it is installed, its version and which integrations are on. When you press a button that needs it, it takes the loadout from the page. It reads nothing else there.
- **On any other site**: nothing, until you turn on the integration for that site. Each integration has its own switch and is off when you install the extension.
- **It sends nothing to anyone.** Not to Bosun, not to SPViewer's server, not to anybody else. It has no network access of its own. Its source is in [Bosun's repository](https://github.com/MightyOwl4/star-citizen-bosun/tree/main/extension), with a test that fails if a network request ever appears in it.

## Installing it

The extension is not in a browser store. You load it from a folder, which takes a minute. It works in Chrome and in browsers built on it (Edge, Brave, Opera). It does not work in Firefox.

1. **Download** `bosun-extension.zip`. The **Load in SPViewer** button on a ship's page links to the file that matches the site. It is attached to Bosun's web releases on [GitHub](https://github.com/MightyOwl4/star-citizen-bosun/releases), with a `.sha256` file beside it.
2. **Unzip it** somewhere you will keep it. The browser loads the extension from that folder every time it starts, so do not put it in Downloads and clean it away later.
3. Open your browser's extensions page (`chrome://extensions` in Chrome) and turn on **Developer mode**, top right.
4. Press **Load unpacked** and pick the unzipped `bosun-extension` folder.

To check the download, compare the file's hash with the `.sha256` file: `Get-FileHash bosun-extension.zip` in PowerShell.

Your browser may remind you now and then that you have an extension in developer mode. That is the browser's notice for every extension loaded from a folder.

## The extension's page

Click the extension's icon in the browser's toolbar. The page lists the integrations, each with a switch and a sentence saying what it does on its site, and shows the version.

Turning an integration on makes the **browser** ask you about that one site. If you refuse, the switch stays off. Turning it off gives the site back.

## Load in SPViewer

With the integration on, **Load in SPViewer** on a [ship's page](/reference/web/screens/fleet/) (or on a ship someone shared with you) opens SPViewer in a new tab on that hull, with the loadout in place.

What goes over: the hull, and for every component port Bosun's ship page shows, the component and, for a crafted part, the quality of each of its blueprint slots. A part without slot qualities (fitted loose, bought at a shop, the hull's own) goes over uncrafted. Missiles and paints are not Bosun's and stay as SPViewer has them.

What the extension does on spviewer.eu, and only in the tab it opened for you:

- It reads the open ship's list of ports from the page.
- It saves one loadout where SPViewer keeps your saved loadouts, in this browser. It is named **Bosun — \<your ship's name\>**; a second ship that would get the same name is numbered.
- The page reloads once, and the extension opens SPViewer's loadout manager and presses **Load** on that entry. If it cannot find the buttons, a line at the top of the page tells you which entry to load.

Handing the same ship over again updates its own entry. What you changed in SPViewer on missiles, paints and anything else Bosun does not hand over is kept. If you renamed the entry, it is yours: it is left alone and a new one is made.

To tell which entry belongs to which ship, the extension keeps a note in its own storage on your computer: the ship's id in Bosun, the entry, and its name. The note goes nowhere and is gone when you remove the extension.

If something could not be carried over, it is named: before SPViewer opens when Bosun's own check held a part back, and in the line at the top of SPViewer's page when SPViewer does not know a component or a port.

SPViewer is somebody else's site and may change. When it does, the integration says that it needs a newer extension and writes nothing.

## Updating it

An extension loaded from a folder does not update itself. When the site needs a newer one, **Load in SPViewer** tells you and links the new zip. Unzip it over the old folder, then press the reload arrow on the extension's card on the extensions page.

## Removing it

Press **Remove** on the extension's card on the extensions page, and delete the folder. The loadouts it saved in SPViewer stay there until you delete them in SPViewer's loadout manager.

## Related guides

- [Keep your fleet and its loadouts](/guides/ships/fleet-and-loadouts/)
- [What Bosun reads](/privacy/what-bosun-reads/)
