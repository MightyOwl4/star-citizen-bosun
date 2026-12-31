---
title: "Vision helper"
description: "A local AI model that reads each capture a second time."
sidebar:
  order: 10
---

A local AI model that reads each capture a second time.

## What it does

The vision helper is optional. It is a small vision model that you run on your own machine. With it, every capture is read twice: by Bosun's built-in text reading and by the model, neither seeing the other's result. The two are compared cell by cell. Where they agree, the amber mark clears. Where they disagree, the confirm window shows one reading and offers the other with a right-click. Nothing skips the confirm window.

Bosun ships no model, and the pictures go only to the address you set as the [helper endpoint](/reference/desktop/settings/helper-endpoint/), by default your own machine. Without a model Bosun works as before, and its main window says so: the line starting "vision helper:" shows the model and "ready", or why it is off, with a **Retry** button. The hum during a read tells you too: a slow sonar sweep means the model is reading, the plain hum means it is not.

## Default

**Use the vision helper** is ticked. It has no effect until a model answers at the endpoint.

## Where to find it

Settings window, tab **Scanning**, group **Vision helper**, tick box **Use the vision helper**.

## Setting it up

1. Install [ollama](https://ollama.com/download). It serves the model on your machine.
2. In a terminal, fetch the model (about 6 GB): `ollama pull qwen3-vl:8b-instruct`. Take the `-instruct` name; the plain `qwen3-vl:8b` is slower and worse at this. `qwen3-vl:4b-instruct` (about 3 GB) is the lighter choice.
3. In PowerShell, once:

   ```powershell
   [Environment]::SetEnvironmentVariable('OLLAMA_KEEP_ALIVE','-1','User')
   [Environment]::SetEnvironmentVariable('OLLAMA_CONTEXT_LENGTH','8192','User')
   [Environment]::SetEnvironmentVariable('LLAMA_ARG_CACHE_RAM','0','User')
   ```

   The first keeps the model loaded. Without the second, ollama reserves about 10 GB for room this job never needs. Without the third, it keeps every scan it has read in memory, up to 8 GB, and none is ever asked for again. Then quit ollama from its tray icon and start it again.
4. Optional, NVIDIA cards: Control Panel → Manage 3D settings → ollama → *CUDA - Sysmem Fallback Policy* = *Prefer No Sysmem Fallback*. A tight fit then fails cleanly (helper off) and does not make the game stutter.
5. Start Bosun and read the "vision helper:" line.

## Memory

On the graphics card the 8B model holds about 6.6 GB of video memory for the whole session, beside the game. A 32 GB card runs the 8B model with a capture read in 5–8 seconds (measured). On a 24 GB card take the 4B model. With 16 GB or less, run the model from system memory by also setting `CUDA_VISIBLE_DEVICES` to `-1`; expect a minute or more per capture and raise the [helper timeout](/reference/desktop/settings/helper-timeout/).

A model on the graphics card still counts against system memory: Windows reserves system memory to match the video memory a program takes. The reserve uses no RAM, but it counts against what Windows can hand out (RAM plus page file), and so does the game's. Let Windows manage the page file, or give it room.

## When to change it

Untick it if you do not run a model and do not want Bosun to look for one at start.

## Related guides

- [Scan a refinery screen](/guides/storage/scan-a-refinery-screen/)
- [Scan your boxes](/guides/storage/scan-your-boxes/)
- [Startup command](/reference/desktop/settings/startup-command/), to have Bosun start the model for you
