---
title: "When something does not work"
description: "The usual suspects, for the site and for the desktop app."
sidebar:
  order: 2
---

The usual suspects, for the site and for the desktop app. If yours is not here, ask on the [Discord](https://discord.gg/T8fceZxsze); [Where to ask](/help/get-help/) says what to bring.

## The desktop app does not start

- **Windows stopped it.** The file is not signed yet, so SmartScreen asks once: **More info**, then **Run anyway**. See [Why Windows warns](/help/why-windows-warns/).
- **A box says "Bosun could not start".** It names the reason. The same reason, with more detail, is in the log.
- **Nothing appears at all.** Look in the tray first: closing the Bosun window does not quit it, and **Show window** in the tray menu brings it back. Otherwise open `%USERPROFILE%\.bosun\bosun.log` and bring it to the Discord.

## A hotkey does nothing

Bosun takes a picture only while Star Citizen is the window in front. Pressed anywhere else, nothing is captured, and a buzz and a tray note say so.

Run the game borderless or windowed. Bosun's windows are ordinary windows on top of it.

## A capture reads wrong

Bosun reads a screen, so it can misread. Lighting, resolution and upscaling all matter. The review window marks every value it is unsure of, and nothing reaches your account until you confirm: correct the cell there.

- **After a game patch** a capture may stop recognising a screen until Bosun catches up.
- **A second reader helps.** The optional [vision helper](/reference/desktop/settings/vision-helper/) reads every capture a second time on your own machine. Where the two readers agree the doubt clears; where they differ you see both.
- **Bring the evidence.** The capture and what was read from it are in `%USERPROFILE%\.bosun\captures`. Check the picture for other players' names before posting it.

## Telemetry says refused

In the desktop app's **Settings…** → **Logbook**, the **Now** lines say what the telemetry is doing:

- **"the game refused the passphrase"** — it was regenerated in the game, or you are running another channel's game. Copy the current passphrase from the game's options, paste it into **Telemetry passphrase** and click **Use it**. Bosun tries again once a minute by itself.
- **"not read — no passphrase pasted"** — paste one. [Turn on the logbook and telemetry](/guides/setup/turn-on-the-logbook/) shows where to find it.
- **"no stream"** — the game is not running, or **Game Telemetry** is off in its options.
- **"not read (location and balance is switched off)"** — tick **Location, balance and ships** and save.

See [telemetry passphrase](/reference/desktop/settings/telemetry-passphrase/).

## Nothing arrives in the logbook

Work down the **Logbook** group in the desktop app's **Settings…**:

1. **Is it on?** "Off — nothing is read." means you have not agreed. Click **Turn on…**. "On — from the next start of Bosun." means restart Bosun.
2. **Is the log followed?** If the **Log** line reads "not followed", name the folder that holds `Game.log` in [Game log](/reference/desktop/settings/game-log/).
3. **Is this the live universe?** On a test universe the Now lines say so, and nothing is kept.
4. **Are both switches ticked?** A group that is off is dropped when read.
5. **Are you signed in?** Signed out or offline, events wait: **Kept here** counts them as "waiting to be sent", with the reason if a send failed. They go out once you are signed in again.

Events older than 90 days stay on your machine only; your account keeps 90 days.

To watch it live, tick **Event overlay** in the tray menu: it lists the last things Bosun captured over the game's window, each marked sent, waiting, refused or local.

## The website

- **"Bosun has been updated since this tab loaded."** Click **Reload**.
- **"Authorization required".** The page is for signed-in players. Sign in and you continue to the same page.
- **A patch banner will not go away.** It stays until you roll the patch or choose **Leave as is**. See [After a patch or a wipe](/guides/more/after-a-patch/).
