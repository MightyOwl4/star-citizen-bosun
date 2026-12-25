---
title: "Tray icon and menu"
description: "Where the desktop app lives while you play."
sidebar:
  order: 1
---

Where the desktop app lives while you play.

## What this screen is for

Bosun runs beside the game and stays out of its way. Its icon sits in the Windows notification area (the tray). Closing Bosun's main window does not quit the app; it goes on running in the tray, ready for your hotkeys. Short notes from the tray icon tell you how a scan went while you are in the game.

## The parts of the screen

**The icon.** Hover it and it reads "Bosun v1.0.0 — armed", or what the app is doing: "parsing capture…", "collecting boxes…", "importing past sessions…".

**The menu** (right-click the icon):

- the status, as on the icon
- "hotkey: …", the [refinery hotkey](/reference/desktop/settings/refinery-hotkey/) in use
- "extractor: …", which says how screens are read and whether the optional Tesseract was found
- **Show window** brings the main window back
- **Settings…** opens the [Settings window](/reference/desktop/windows/settings/)
- **Event overlay** shows or hides the [overlay](/reference/desktop/windows/overlay/); ticked from the start when the [setting](/reference/desktop/settings/event-overlay/) is on
- **Quit** closes Bosun

**The notes.** Examples: "Bosun — pushed" with the number of orders and yield rows, "Bosun — boxes replaced", "Bosun — nothing captured" when the game was not the window in front, "Bosun — sign in required", "Bosun — scan failed".

**The main window.** It shows the two hotkeys, the "vision helper:" line with **Retry**, how many captures are kept, the [sign-in](/reference/desktop/settings/sign-in/) line, the **Collect boxes** and **Scan screenshot…** buttons, the scan log, **mute sounds** with a volume slider, **Settings…** and **Quit**.

## What you can do here

- Check that Bosun is running and armed before you scan.
- Open the settings or the overlay without looking for the main window.
- Read a screenshot you already have: **Scan screenshot…** in the main window, or drop the picture on the window. It goes through the same reading and the same confirm window as a hotkey capture.
- Look up what happened to a scan in the scan log: read, sent, dismissed or failed, with the time and the place.
- Mute the sounds or change their volume. The sounds are how Bosun reaches you in the game: a hum while it reads, a ping when the confirm window is up, a buzz when something failed.
- Quit Bosun. A model server that Bosun's [startup command](/reference/desktop/settings/startup-command/) started is stopped with it.

If Bosun does not start or the icon never appears, the app's log at `%USERPROFILE%\.bosun\bosun.log` says why. Bring it to the [Discord](https://discord.gg/T8fceZxsze).

## Related guides

- [Install the desktop app](/guides/setup/install-the-desktop-app/)
- [Scan a refinery screen](/guides/storage/scan-a-refinery-screen/)
- [Troubleshooting](/help/troubleshooting/)
