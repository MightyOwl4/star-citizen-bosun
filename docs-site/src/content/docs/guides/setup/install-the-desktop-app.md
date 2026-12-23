---
title: "Install the desktop app"
description: "Download it, check it, run it and sign in."
sidebar:
  order: 2
---

Download it, check it, run it and sign in. The desktop app is optional: the website works without it.

## Before you start

- The app runs on Windows only.
- You need a Bosun account. If you have none yet, start with [Your first ten minutes](/guides/setup/first-ten-minutes/).
- Run the game borderless or windowed. Bosun's windows are ordinary windows on top of it.

## 1. Download and check the file

1. Open the [Capture page](https://sc-bosun.space/capture) of the website (the **Capture** card on the home page) and click **Download for Windows**. It takes you to the latest release in Bosun's repository.
2. Take `bosun-setup-X.Y.Z.exe`. It installs Bosun for your Windows account only, asks for no administrator rights, and adds a Start menu entry and an uninstaller. It touches neither the game nor your data.
3. Optional: compare the file's SHA-256 with the one on the release page. [Why Windows warns](/help/why-windows-warns/) shows how.

The plain `bosun-X.Y.Z.exe` beside it is the same program without the installer, to run from wherever you keep it.

## 2. Get past the Windows warning

The files are not signed yet, so Windows SmartScreen stops them once.

1. Run the file. Windows shows "Windows protected your PC".
2. Click **More info**.
3. Click **Run anyway**.

![The first SmartScreen dialog, with the More info link](../../../../assets/screenshots/smartscreen-1.png)

What the warning means, and how to check the file, is on [Why Windows warns](/help/why-windows-warns/).

## 3. First start

1. Go through setup. A desktop shortcut is offered and is off unless you tick it.
2. Leave **Start Bosun** ticked on the last page, or start Bosun from the Start menu.
3. The Bosun window opens. Its first line reads "Refinery capture armed", with the hotkey to press.
4. Bosun asks whether to keep a logbook. **No** is a fine answer for now; [Turn on the logbook](/guides/setup/turn-on-the-logbook/) covers it.

![The Bosun window: the armed hotkeys, the extractor and vision helper lines, the sign-in line, Scan screenshot… and the scan log](../../../../assets/screenshots/desktop-main-window.png)

Closing the window does not quit Bosun: it stays in the [tray](/reference/desktop/windows/tray/). **Quit** is in the window and in the tray menu.

## 4. Sign in

1. In the Bosun window, click **Sign in with Discord** or **Sign in with Google** — the same one you use on the website.
2. Your browser opens. Finish the sign-in there.
3. The window now reads "signed in:" with your name, and a tray note confirms it.

A capture can be read without signing in, but it cannot be sent to your account. See [Sign in and out](/reference/desktop/settings/sign-in/).

## What next

- [Scan a refinery screen](/guides/storage/scan-a-refinery-screen/).
- [Turn on the logbook and telemetry](/guides/setup/turn-on-the-logbook/).
- If nothing appears after "Run anyway": [When something does not work](/help/troubleshooting/).
