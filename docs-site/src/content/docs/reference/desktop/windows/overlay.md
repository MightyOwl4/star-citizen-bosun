---
title: "Overlay"
description: "The small status panel over the game."
sidebar:
  order: 5
---

The small status panel over the game.

## What this screen is for

The event overlay is a readout for troubleshooting. It shows the last things Bosun captured and whether they were sent to your account, so that you can see the logbook and your scans working without leaving the game.

It is a window of Bosun's own, placed over the game by Windows. Nothing is drawn into the game and nothing of the game is read for it; it shows what Bosun has already stored on your machine. Clicks pass through it to the game, and it never takes the keyboard.

## The parts of the screen

The overlay is a narrow column of text in the bottom-right corner of the game's window. It grows upward as entries come in.

**The first line** reads "BOSUN", then where the logbook says you are ("in flight / unknown" when it cannot tell), the state of the telemetry, and "all sent" or how many events are waiting to be sent.

**The entries** are the last 21 things captured, oldest at the top: logbook events, refinery scans and box scans, and the UEX monitor's last notice in its place by time. Each takes two lines: the time (your computer's clock from desktop 1.0.1; UTC in 1.0.0), the kind and the state, then a few words on what happened. The colour of the first line is the state:

- green, **sent**: it is in your account
- yellow, **waiting**: not sent yet, for example while you are signed out or offline
- red, **refused**: sending failed
- blue, **local**: a scan that was read or dismissed; nothing left your machine

Other players' handles are never shown on it, because your screen may be recorded or streamed.

## What you can do here

- **Turn it on or off:** tray menu → **Event overlay**. It starts hidden unless [Show the event overlay when Bosun starts](/reference/desktop/settings/event-overlay/) is ticked in Settings.
- **Check that the logbook follows you.** Arrive somewhere, buy something, and see the entry appear and turn green.
- **See why something is not arriving.** Entries that stay yellow mean nothing is being sent; check that you are [signed in](/reference/desktop/settings/sign-in/).

The overlay shows only while you are in the universe and the game is the window in front. Alt-tab away and it goes; come back and it returns. It knows you are in the universe from the logbook, so it needs the [logbook on](/reference/desktop/settings/logbook-on-off/) with **Location, balance and ships** ticked. It is visible over a game in windowed or borderless mode only; exclusive fullscreen covers every other window.

## Related guides

- [Turn on the logbook](/guides/setup/turn-on-the-logbook/)
- [Read your logbook](/guides/logbook/read-your-logbook/)
- [Troubleshooting](/help/troubleshooting/)
