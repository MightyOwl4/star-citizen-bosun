---
title: "Turn on the logbook and telemetry"
description: "Let Bosun read the game's log and its telemetry stream."
sidebar:
  order: 3
---

Let the desktop app read the game's own log file and its local telemetry stream, and keep a logbook in your account: where you are, your aUEC balance, and what moved through your inventory and the shops.

## Before you start

- The desktop app is installed and signed in. See [Install the desktop app](/guides/setup/install-the-desktop-app/).
- Nothing is read until you agree. What is sent and what is never sent is listed in the question itself, and on [What Bosun reads](/privacy/what-bosun-reads/).
- Only the live universe is kept. Play on a test universe (PTU) is not recorded.

## 1. The one question

At its first start Bosun asks **keep a logbook?** The dialog lists what is sent to your account and what is never sent.

1. Read it and click **Agree**. Closing the dialog, Escape and **No** all mean No.
2. Bosun then asks whether to import past sessions from the logs the game keeps on your machine. Yes or No; you can do it later. See [Import past sessions](/reference/desktop/settings/import-past-sessions/).

Answered No earlier? Open **Settings…** in the Bosun window or the tray menu, find the **Logbook** group and click **Turn on…**. The same question appears. See [Logbook on and off](/reference/desktop/settings/logbook-on-off/).

Two switches in that group choose what is kept: **Location, balance and ships** and **Inventory movements, purchases and transfers**. A group that is off is dropped when read, never stored. See [Logbook: what is kept](/reference/desktop/settings/logbook-kinds/).

The log file is found automatically. If it is not, name its folder in [Game log](/reference/desktop/settings/game-log/).

## 2. Telemetry: paste the passphrase

Your balance comes from the game's telemetry stream. Since Star Citizen 5.0 the game hands it only to an app that knows its passphrase.

1. In the game's options, go to the page with the FOIP settings and scroll to the bottom.
2. Set **Game Telemetry** to **Yes**.
3. Click the passphrase shown there to copy it.
4. In Bosun, open **Settings…** → **Logbook** and paste it into **Telemetry passphrase**. Click **Use it**.

Leave **Game Telemetry Actions** and **Debug Info** on No, and **Local Services Access** on Local Only. Bosun needs none of them: it reads your balance from the stream and never asks the game to do anything.

The passphrase stays on your machine and is sent nowhere but to the game. See [telemetry passphrase](/reference/desktop/settings/telemetry-passphrase/).

## 3. Check that it delivers

With the game running, look at the **Now** lines in **Settings…** → **Logbook**:

- **Log** names the file being followed and the time of the last event.
- **Telemetry** reads "delivering".
- **Kept here** counts the events, and how many are waiting to be sent.

On the website, your place and balance appear in the top bar once the first events have arrived. [Settings → Logbook](/reference/web/settings/logbook/) shows what your account keeps.

If Telemetry reads "refused", or nothing arrives, see [When something does not work](/help/troubleshooting/).

## What next

- [Read your logbook](/guides/logbook/read-your-logbook/).
- [Delete your logbook](/guides/logbook/delete-your-logbook/).
