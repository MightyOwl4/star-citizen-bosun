---
title: "What Bosun reads, and what leaves your machine"
description: "Source by source: the screens, the game's log, the telemetry stream."
sidebar:
  order: 1
---

The website knows only what you type into it. This page is about the desktop app, which can look at three things on your computer. Each is off until you start it or agree to it.

Bosun never reads the game's memory, never injects into or hooks the game's process, never changes the game's files, and never presses a key or moves the mouse for you. The binding text is [Bosun's commitment](https://github.com/MightyOwl4/star-citizen-bosun/blob/main/COMMITMENT.md).

## Screens, on a hotkey

The app captures the screen when you press its hotkey, or during a scan you started:

- **A refinery capture**: one screenshot when you press the [refinery hotkey](/reference/desktop/settings/refinery-hotkey/) (Ctrl+Alt+R unless you changed it).
- **A box scan**: after you press the [box-scan chord](/reference/desktop/settings/box-scan-chord/) (Ctrl+Alt+Z), one screenshot per box tile you hover, until you end the scan. To time the shot, the app asks Windows where the cursor is and whether the snapshot key is down.

A frame is taken only while Star Citizen is the window in front. Otherwise nothing is grabbed, and a buzz and a tray note say so.

The screenshot is read on your own machine. A review window shows what was read, and nothing reaches your account until you confirm.

## The game's log

Only with the logbook switched on. The app follows the game's own log file, `Game.log`, read-only. It looks at a line only as far as its tag, against a fixed list of events; a line that is not on the list is dropped there. See [Game log](/reference/desktop/settings/game-log/).

The game keeps the logs of past sessions too. The app reads those only if you say yes to importing them, which is a separate question.

## The telemetry stream

Only with the logbook's "Location, balance and ships" switch on, and only with the passphrase you paste into Bosun's settings. Without a passphrase no connection is opened. Bosun does not take the passphrase from the game's files.

One figure is read from the stream: your aUEC balance. Bosun reads from the stream and never sends the game a command. See [Telemetry passphrase](/reference/desktop/settings/telemetry-passphrase/).

## What stays on your computer

- The screenshots. They are kept in `%USERPROFILE%\.bosun\captures\` (the last 200, for 30 days, unless you changed that) until you delete them.
- The log file and the telemetry stream themselves.
- The telemetry passphrase. It is sealed for your Windows user and sent nowhere but to the game.
- What you type into a kiosk, your health, position and flight data. They are not read.
- Your in-game handle. It is used to tell your own lines in the log from other players'.
- The vision helper, if you run one. It is a model on your own machine.
- The app's own copy of the logbook, until you clear it.
- The app's log, `%USERPROFILE%\.bosun\bosun.log`, unless you bring it to the Discord yourself.

## What goes to your account, and under which switch

What the desktop app sends goes to your own account. It is never pooled across players, never passed to anyone, never sold.

| What | When |
| --- | --- |
| The values of a refinery capture or a box scan | When you press Confirm in the review window |
| Location changes, your aUEC balance when it changes, ships boarded and left, ships called and stored, when the game was started and closed, when you entered and left the universe | Logbook on, and the switch **Location, balance and ships** |
| Items moved in or out of an inventory, cargo taken down a freight elevator, purchases and sales at shops, commodity trades, ore sold at a refinery, aUEC you sent or received | Logbook on, and the switch **Inventory movements, purchases and transfers** |
| The pair of a game place code and the place you confirmed a capture at, when Bosun did not know the code yet | When you confirm that capture |

The logbook asks once, before anything is read, and no answer means no. A kind that is switched off is dropped when read and never stored. A new kind of reading is a new question.

Nothing about other players is sent, with two exceptions: the handle on the other side of an aUEC transfer, and the handle of the owner of a ship you board.

Your account keeps 90 days of logbook history. Only you can see it: no lens, organisation, share link or AI connection includes it. The operator reads the place-code pairs, and nothing else of the logbook, to teach Bosun the code for everyone.

To switch it on or off, see [Turn on the logbook](/guides/setup/turn-on-the-logbook/) and [Logbook on or off](/reference/desktop/settings/logbook-on-off/).
