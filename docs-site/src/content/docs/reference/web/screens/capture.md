---
title: "Capture"
description: "The page that offers the desktop app."
sidebar:
  order: 15
---

**Bosun Capture** is the page on the website that presents the desktop app and carries its download. Its address is `sc-bosun.space/capture`. You can read it without signing in.

## What this screen is for

Explaining what the desktop app does before you run it, and giving you the download. Everything the page describes is optional: the website works without the desktop app.

## The parts of the screen

- **Download for Windows**, at the top and again under **Get it**. It leads to the releases, where each version has its files. If downloads are paused, the page says "Download paused for the moment" instead.
- **What it does**: one hotkey captures a refinery screen; a review dialog shows what was read and flags what is uncertain; the app sits in your tray.
- **How it works**: the screenshot is read on your own machine, and nothing leaves it until you approve the result. This part also covers two optional extras you install yourself: Tesseract OCR as a second opinion on digits, and the experimental **AI Vision helper**.
- **Box scan** (experimental): reading box tiles at a storage kiosk.
- **Logbook**: what the app reads from the game's log file and local telemetry if you agree. It asks once, and no answer means no.
- **What it will never do**: no memory reading, no injection, no hooks, no input automation, nothing that touches the game process, and no game file is ever changed.
- **Don't take our word for it**: the source code is open, with a ready-made prompt to have an AI check the version you run.
- **Get it**: which file to take.

## What you can do here

Download the app. Take `bosun-setup`: it installs Bosun for your Windows account only, asks for no administrator rights, and adds a Start menu entry and an uninstaller. The plain `bosun` exe beside it is the same program without the installer.

The files are not signed yet, so Windows SmartScreen warns the first time: **More info**, then **Run anyway**. Every release publishes its SHA-256, so you can check the file you got. If nothing appears after starting the app, its log at `%USERPROFILE%\.bosun\bosun.log` says why. Bring it to the [Discord](https://discord.gg/T8fceZxsze).

## Related guides

- [Install the desktop app](/guides/setup/install-the-desktop-app/)
- [Why Windows warns about the desktop app](/help/why-windows-warns/)
- [Check Bosun without being a developer](/privacy/check-bosun-with-an-ai/)
- [What Bosun reads, and what leaves your machine](/privacy/what-bosun-reads/)
- [Scan a refinery screen](/guides/storage/scan-a-refinery-screen/)
