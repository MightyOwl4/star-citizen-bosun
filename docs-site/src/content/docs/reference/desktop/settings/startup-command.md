---
title: "Startup command"
description: "A command Bosun runs at start to bring the helper up."
sidebar:
  order: 14
---

A command Bosun runs at start to bring the helper up.

## What it does

The startup command is one command line that Bosun runs when it starts, so that you need not start the [vision helper](/reference/desktop/settings/vision-helper/)'s model by hand. It runs as if you had typed it in a terminal, with your own rights, and without a console window.

- It runs only when the vision helper is on and nothing answers at the [helper endpoint](/reference/desktop/settings/helper-endpoint/) yet. A server that is already up is left alone, and a note says the command was not run.
- Bosun then waits for the endpoint to answer, for as long as **Wait for the helper** allows.
- If the command cannot be started, ends with an error, or the helper never answers, you get an alert with the command's last output and Bosun carries on without the helper. The full output is in `%USERPROFILE%\.bosun\startup.log`.
- When Bosun quits, it stops what the command started. A server that was running before Bosun is never stopped.

A model server started this way does not keep every scan it has read in memory: Bosun sets `LLAMA_ARG_CACHE_RAM` to `0` for it, unless you have set that variable yourself.

## Default

**Startup command** is empty: no command is run. **Wait for the helper** is **60 s** (1 to 600 seconds).

## Where to find it

Settings window, tab **General**, group **Startup**, fields **Startup command** and **Wait for the helper**.

## When to change it

Set it when you want the model to run only while Bosun runs. With ollama, `ollama serve` is enough. Raise the wait when your model takes longer than a minute to load. Leave the command empty when your model server starts with Windows.

The change takes effect when Bosun starts again. **Retry** on the "vision helper:" line of the main window tries the command again.

## Related guides

- [Vision helper](/reference/desktop/settings/vision-helper/)
- [Troubleshooting](/help/troubleshooting/)
