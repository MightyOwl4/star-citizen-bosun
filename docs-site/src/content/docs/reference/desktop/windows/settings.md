---
title: "Settings window"
description: "Every option of the desktop app, in one place."
sidebar:
  order: 6
---

Every option of the desktop app, in one place.

## What this screen is for

The Settings window, titled "Bosun settings", holds the options of the desktop app. Open it with **Settings…** in the main window or in the [tray menu](/reference/desktop/windows/tray/).

## The parts of the screen

![The Bosun settings window as it looked before it had tabs: all groups on one page, in two columns](../../../../../assets/screenshots/desktop-settings.png)

The picture shows the window before it had tabs; the options are the same.

The window has four tabs, and opens on the one you last closed it on. The groups on each:

### General

**Startup**

- [Startup command](/reference/desktop/settings/startup-command/), with **Wait for the helper**

**Hotkeys**

- [Refinery hotkey](/reference/desktop/settings/refinery-hotkey/)
- [Box-scan chord](/reference/desktop/settings/box-scan-chord/)

### Scanning

**Box scan**

- [Scan mode](/reference/desktop/settings/scan-mode/)
- [Snapshot key](/reference/desktop/settings/snapshot-key/)
- [Page key](/reference/desktop/settings/page-key/)
- [Read ahead while collecting](/reference/desktop/settings/read-ahead/)

**Reading**

- [OCR priority](/reference/desktop/settings/ocr-priority/)

**Vision helper**

- [Use the vision helper](/reference/desktop/settings/vision-helper/)
- [Endpoint](/reference/desktop/settings/helper-endpoint/)
- [Model name](/reference/desktop/settings/helper-model/)
- [Timeout per read](/reference/desktop/settings/helper-timeout/)

**Captures**

- [Keep the last](/reference/desktop/settings/captures-kept/)
- […and none older than](/reference/desktop/settings/captures-age-limit/)
- [Extended box-scan evidence](/reference/desktop/settings/capture-evidence/)
- [Delete captures…](/reference/desktop/settings/delete-captures/)

### Logbook

- [Turn on… / Turn off](/reference/desktop/settings/logbook-on-off/)
- [Location, balance and ships; Inventory movements, purchases and transfers](/reference/desktop/settings/logbook-kinds/)
- [Game log](/reference/desktop/settings/game-log/)
- **Now**: which log is followed, the state of the telemetry, how many events are kept and how many wait to be sent
- [Telemetry passphrase](/reference/desktop/settings/telemetry-passphrase/)
- [Import past sessions](/reference/desktop/settings/import-past-sessions/)
- [Clear local logbook](/reference/desktop/settings/clear-local-logbook/)

### Notifications

**UEX monitor**

- [Notify me when a watch finds a listing](/reference/desktop/settings/uex-monitor/), with **Play a sound as well** and **Quiet period**

**Event overlay**

- [Show the event overlay when Bosun starts](/reference/desktop/settings/event-overlay/)

Signing in is not here; it is in the main window. See [Sign in and out](/reference/desktop/settings/sign-in/).

## What you can do here

**Save** writes your changes. Bosun reads its settings when it starts, so it then asks "Restart Bosun now?". Answer Yes and it restarts by itself. **Cancel** drops the changes.

If a value cannot be used, Bosun does not save. It lists what is wrong in red above the buttons, for example a hotkey it cannot use or two keys that are the same, and brings the tab of the first problem to the front. Save and Cancel are for the whole window, whichever tab is showing.

A few things act at once and do not wait for Save: turning the logbook on or off, **Use it** and **Forget** for the telemetry passphrase, **Import past sessions**, **Clear local logbook** and **Delete captures…**.

The settings are kept in a file on your machine, `%USERPROFILE%\.bosun\config.json`. An option equal to its default is not written to the file, so a later change of a default still reaches you. An option that is greyed is set by an environment variable on your machine; its tooltip names the variable.

## Related guides

- [Install the desktop app](/guides/setup/install-the-desktop-app/)
- [Turn on the logbook](/guides/setup/turn-on-the-logbook/)
- [Scan your boxes](/guides/storage/scan-your-boxes/)
