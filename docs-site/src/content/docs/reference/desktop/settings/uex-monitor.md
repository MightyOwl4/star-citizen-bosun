---
title: "UEX monitor notifications"
description: "A Windows notification and a sound when one of your UEX watches finds a listing."
sidebar:
  order: 23
---

A Windows notification and a sound when one of your UEX watches finds a listing, with the browser closed.

## What it does

Watches are made on the website, on [Trade → UEX monitor](/reference/web/screens/trade/#uex-monitor). With this option on, the desktop app reads what your watches found once a minute and shows a Windows notification from its tray icon. Clicking the notification opens the tab in your browser.

One notification covers everything that is new: a single listing is named with its quality, price and place; several are counted. Bosun reads only your own finds and sends nothing.

**Play a sound as well** (from desktop 1.0.2) plays three short chirps with each notification. Windows holds notifications back while a game fills the screen; the sound is heard anyway, so you know to look, and the notification waits in the notification centre. The sound uses the volume slider in Bosun's window and is silent while **mute sounds** is ticked there.

**Quiet period** is the least time between two notifications. What arrives meanwhile is said together when it is over. Set it to 0 to be told every minute something is found.

If the [event overlay](/reference/desktop/windows/overlay/) is shown, its last line repeats the latest notification.

## Default

Off. With it on: the sound plays, and the quiet period is 5 minutes.

## Where to find it

Settings window, tab **Notifications**, group **UEX monitor**: tick boxes **Notify me when a watch finds a listing** and **Play a sound as well**, and **Quiet period**. You must be signed in. The option arrives with desktop 1.0.1; an older Bosun does not have it.

## When to change it

Turn it on if you wait for rare offers and do not keep Bosun open in a browser. Raise the quiet period if notifications come too often. Untick the sound if you only want to read the finds later. The change takes effect when Bosun starts again.

## If no notification shows

- Windows shows none while **Do not disturb** is on, and switches it on by itself for a full-screen game. The sound tells you in the game; the notification waits in the notification centre. To see notifications over the game as well, change the rules for turning Do not disturb on automatically, in Windows under **Settings → System → Notifications**.
- Notifications for Bosun must be allowed in the same Windows page.
- The watch may have lapsed: a watch runs 7 days. Renew it on the website.

## Related guides

- [Watch UEX for goods](/guides/trade/watch-uex-for-goods/)
