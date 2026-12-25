---
title: "Scan a refinery screen"
description: "Capture a refinery order with a hotkey instead of typing it."
sidebar:
  order: 2
---

Capture a refinery order with a hotkey instead of typing it.

## Before you start

- The desktop app is running and signed in. See
  [Install the desktop app](/guides/setup/install-the-desktop-app/) and
  [sign-in](/reference/desktop/settings/sign-in/). Without a sign-in the
  capture is read but cannot be sent to your account.
- Star Citizen must be the window in front. Otherwise nothing is
  captured; a buzz and a tray note say so.

The capture is a screenshot of what is already on your screen. Bosun
sends nothing to the game.

## 1. Open the refinery screen in the game

Go to the refinery terminal and bring up your work orders, so that the
orders and their yield rows are visible.

## 2. Press the hotkey

Press **Ctrl+Alt+R**. That is the default
[refinery hotkey](/reference/desktop/settings/refinery-hotkey/); you can
change it in the app's settings.

A hum plays while the screen is read. If the optional
[vision helper](/reference/desktop/settings/vision-helper/) is running,
the hum carries a slow sonar sweep and the capture is read twice.

## 3. Check what was read

The [confirm window](/reference/desktop/windows/confirm-refinery/) opens
on top of the game. It shows the **Station** and one row per yield:
**Order**, **Material**, **Quality**, **Yield cSCU**.

![The refinery confirm window on top of the game's refinery screen: the station, and one row per yield with its order, material, quality and yield; three yields of order 3 are amber, read with low confidence, and can be compared with the game screen behind](../../../../assets/screenshots/desktop-refinery-capture.png)

- **Amber** is a low-confidence read. Check it against the game.
- **Red** is invalid or missing. It must be fixed before the capture can
  be sent.
- Hover a cell to see who read it. Where two readings disagree,
  right-click or press Ctrl+Space to use the other one.
- Select a cell and press Enter to edit it.
- If the station was not recognised, pick it from the list.
- If an order number could not be read, type it in the **Order** column.
  An order without a number is skipped.

**Confirm all** marks every amber cell as checked without changing a
value.

## 4. Save

Press **OK**, or Ctrl+Enter. The orders go to your account. **Cancel**
sends nothing.

More orders than fit on the screen? Scroll the terminal and capture
again. A recapture is merged into the orders already sent; nothing is
counted twice.

## What next

- On the website, **Storage → Materials** shows the orders under
  **Refinery orders**, each with a countdown until it is ready.
- When an order is finished,
  [collect it](/guides/storage/collect-a-refinery-order/).
- Every order you captured stays in the
  [Refinement log](/reference/web/screens/refinement-log/).
