---
title: "Telemetry passphrase"
description: "The passphrase you paste from the game's options."
sidebar:
  order: 18
---

The passphrase you paste from the game's options.

## What it does

Since Star Citizen 5.0 the game hands its local telemetry only to a program that knows its passphrase. Bosun reads one figure from that telemetry: your aUEC balance, for the logbook. It never asks the game to do anything.

Bosun gets the passphrase one way: you copy it in the game and paste it here. It stays on your machine, sealed for your Windows user. Bosun does not take it from the game's files and sends it nowhere but to the game on your own machine. In the field it is shown as dots; **Show** makes it readable and **Hide** covers it again.

## Default

None. Without a passphrase the telemetry is not read; the rest of the logbook works without it.

## Where to find it

Settings window, group **Logbook**, field **Telemetry passphrase**, with the buttons **Show**, **Use it** and **Forget**.

To get the passphrase:

1. In the game's options, open the page with the FOIP settings and go to the bottom.
2. Set **Game Telemetry** to **Yes**.
3. Click the passphrase shown there. That copies it.
4. Paste it into the field in Bosun and press **Use it**.

Leave **Game Telemetry Actions** and **Debug Info** on **No**, and **Local Services Access** on **Local Only**. Bosun needs none of them.

The passphrase is stored and used at once; you do not need to press Save. The note under the field then reads "Stored and in use. Paste a new one over it to replace it." The **Now** lines show the state of the telemetry, for example "delivering".

## When to change it

Paste a new one when the **Now** lines say the game refused the passphrase. That happens when it was regenerated in the game, or when the game running is another channel's. **Forget** removes the stored passphrase from your machine.

The balance is part of the group **Location, balance and ships**; with that [switch](/reference/desktop/settings/logbook-kinds/) off, the telemetry is not read.

## Related guides

- [Turn on the logbook](/guides/setup/turn-on-the-logbook/)
- [What Bosun reads](/privacy/what-bosun-reads/)
